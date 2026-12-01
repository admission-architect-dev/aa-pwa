/**
 * Loads the free IELTS sample (MOCK-01, MOCK-14).
 *
 *   pnpm load-ielts-sample                          load as a draft (not public)
 *   pnpm load-ielts-sample --reviewer "Teacher Name"   publish after a teacher approved it
 *   pnpm load-ielts-sample --reviewer "Name" --confirm-db <db>   any database except aa_dev
 *
 * Content is never edited in place: a changed file becomes a new version and old
 * attempts keep the version they answered. It never prints the database link.
 *
 * Self-contained on purpose (plain Node runs it, without the app's "@/" paths).
 * tests/integration/ielts-sample-load.test.ts checks it agrees with the app's schema.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import mongoose from "mongoose";
import { z } from "zod";

const DEV_DATABASE = "aa_dev";
const DEFAULT_FILE = "content/ielts-sample/reading-01.json";
const FORM_KEY = "ielts-reading-sample";
const QUESTION_COUNT = 13;

const text = (max: number) => z.string().trim().min(1).max(max);
const normalise = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

const itemSchema = z
  .strictObject({
    itemKey: z.string().trim().regex(/^[a-z0-9-]{1,60}$/),
    type: z.enum(["true_false_not_given", "single_choice", "gap_fill"]),
    stem: text(600),
    options: z.array(text(200)).max(6),
    accepted: z.array(text(100)).min(1).max(10),
    explanation: text(1000),
    origin: z.enum(["in_house", "licensed", "ai_reviewed"]),
  })
  .refine((item) => {
    if (item.type === "gap_fill") return item.options.length === 0;
    const options = new Set(item.options.map(normalise));
    return item.options.length >= 2 && item.accepted.every((answer) => options.has(normalise(answer)));
  }, "Choice answers must be one of the options, and gap fills have no options");

const fileSchema = z
  .strictObject({
    formKey: z.literal(FORM_KEY),
    title: text(120),
    passage: z.strictObject({ title: text(160), paragraphs: z.array(text(3000)).min(1).max(12) }),
    items: z.array(itemSchema).length(QUESTION_COUNT),
  })
  .refine((file) => new Set(file.items.map((item) => item.itemKey)).size === file.items.length, "Question keys must be unique");

export type SampleFile = z.output<typeof fileSchema>;
type SampleItem = SampleFile["items"][number];
type ItemDoc = SampleItem & { _id: string; version: number; createdAt: Date; updatedAt: Date };
type FormDoc = {
  _id: string;
  formKey: string;
  version: number;
  status: "draft" | "live" | "retired";
  title: string;
  passage: SampleFile["passage"];
  itemIds: string[];
  contentHash: string;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
export type LoadResult = { formId: string; version: number; status: FormDoc["status"]; changed: boolean };

export function validateFormFile(raw: unknown): SampleFile {
  const parsed = fileSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const first = parsed.error.issues[0];
  throw new Error(`The content file isn't valid at ${first?.path.join(".") || "the top level"}: ${first?.message ?? "unknown problem"}`);
}

export function parseArgs(args: readonly string[]): { reviewer: string | null; confirmDb?: string; file: string } {
  let reviewer: string | null = null;
  let confirmDb: string | undefined;
  let file = DEFAULT_FILE;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!.trim();
    if (arg === "--reviewer") {
      reviewer = (args[++i] ?? "").trim();
      if (reviewer.length < 2 || reviewer.length > 100) throw new Error('Give the approving teacher\'s name, for example: --reviewer "Teacher Name".');
    } else if (arg === "--confirm-db") confirmDb = (args[++i] ?? "").trim();
    else if (arg === "--file") file = (args[++i] ?? "").trim();
    else throw new Error(`Unknown option ${arg}. Use --reviewer, --confirm-db or --file.`);
  }
  return { reviewer, confirmDb, file };
}

/** Anything but the development database needs its exact name typed. */
export function checkTarget(databaseName: string, confirmDb: string | undefined): void {
  if (databaseName !== DEV_DATABASE && confirmDb !== databaseName) {
    throw new Error(`Refusing to run on "${databaseName}". Add --confirm-db ${databaseName} if this is really the target.`);
  }
}

const itemContent = (item: SampleItem) => JSON.stringify([item.type, item.stem, item.options, item.accepted, item.explanation, item.origin]);

export async function loadSampleForm(connection: mongoose.Connection, raw: unknown, approval: { reviewer: string } | null, now: Date): Promise<LoadResult> {
  const file = validateFormFile(raw);
  const contentHash = createHash("sha256").update(JSON.stringify(file)).digest("hex");
  const forms = connection.collection<FormDoc>("mockForms");
  const items = connection.collection<ItemDoc>("mockItems");
  const session = await connection.startSession();
  try {
    return await session.withTransaction(async () => {
      const [latest] = await forms.find({ formKey: FORM_KEY }, { session }).sort({ version: -1 }).limit(1).toArray();
      const retireLive = () => forms.updateMany({ formKey: FORM_KEY, status: "live" }, { $set: { status: "retired", updatedAt: now } }, { session });

      if (latest?.contentHash === contentHash) {
        if (!approval || latest.status === "live") return { formId: latest._id, version: latest.version, status: latest.status, changed: false };
        await retireLive();
        await forms.updateOne({ _id: latest._id }, { $set: { status: "live", reviewedBy: approval.reviewer, reviewedAt: now, updatedAt: now } }, { session });
        return { formId: latest._id, version: latest.version, status: "live" as const, changed: true };
      }

      const itemIds: string[] = [];
      for (const item of file.items) {
        const [current] = await items.find({ itemKey: item.itemKey }, { session }).sort({ version: -1 }).limit(1).toArray();
        if (current && itemContent(current) === itemContent(item)) {
          itemIds.push(current._id);
          continue;
        }
        const _id = randomUUID();
        await items.insertOne({ _id, ...item, version: (current?.version ?? 0) + 1, createdAt: now, updatedAt: now }, { session });
        itemIds.push(_id);
      }
      if (approval) await retireLive();
      const form: FormDoc = {
        _id: randomUUID(),
        formKey: FORM_KEY,
        version: (latest?.version ?? 0) + 1,
        status: approval ? "live" : "draft",
        title: file.title,
        passage: file.passage,
        itemIds,
        contentHash,
        reviewedBy: approval?.reviewer ?? null,
        reviewedAt: approval ? now : null,
        createdAt: now,
        updatedAt: now,
      };
      await forms.insertOne(form, { session });
      return { formId: form._id, version: form.version, status: form.status, changed: true };
    });
  } finally {
    await session.endSession();
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const raw: unknown = JSON.parse(readFileSync(options.file, "utf8"));
  validateFormFile(raw);
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI isn't set.");
  // MONGODB_DB names the database when the link doesn't (same as the app, src/config/env.ts).
  const dbName = process.env.MONGODB_DB?.trim();
  await mongoose.connect(uri, dbName ? { dbName } : {});
  try {
    checkTarget(mongoose.connection.name, options.confirmDb);
    const result = await loadSampleForm(mongoose.connection, raw, options.reviewer ? { reviewer: options.reviewer } : null, new Date());
    console.log(`IELTS sample version ${result.version} is ${result.status}${result.changed ? "" : " (no change)"}.`);
    if (result.status === "draft") console.log("It isn't public. After a teacher approves it, run this again with --reviewer.");
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message.replace(/mongodb(\+srv)?:\/\/\S+/g, "[database link]") : "Something went wrong.");
    process.exitCode = 1;
  });
}
