import { createHash, randomUUID } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

import mongoose from "mongoose";

import type { StatusCounts } from "@/features/university-finder/catalogue-import";
import { MAX_IMPORT_BYTES } from "@/features/university-finder/constants/catalogue-import.constants";
import { COUNTRY_NAMES, LEVEL_LABELS, LEVELS } from "@/features/university-finder/constants/university.constants";
import { applyCourses, applyUniversities, CATALOGUE_SHEETS, chunk, issuesCsv, OPS_PER_CHUNK, planCatalogue } from "@/features/university-finder/server/catalogue-apply";
import { countVisibility, switchNextBatch, type VisibilitySelection, visibilitySelection } from "@/features/university-finder/server/catalogue-visibility-batch";
import { recordAudit } from "@/lib/audit/record-audit";
import { newId } from "@/lib/db/base-schema";
import { readXlsx } from "@/lib/files/xlsx";

/**
 * R146: catalogue imports and "Show to students" from a laptop, because the live site's free plan
 * can't carry them (R144). It runs the Admin import's own code, previews first, and writes only after
 * the database name is typed. Guide: docs/CATALOGUE_FROM_LAPTOP.md.
 *
 *   pnpm catalogue import "C:\path\to\UK.xlsx"
 *   pnpm catalogue show GB [--level bachelors]
 *   pnpm catalogue hide GB [--level bachelors]
 *
 * CATALOGUE_DB_URL comes from .env.catalogue (git-ignored). It must be the catalogue-only database
 * login: a login that can reach users or payments, or delete anything, is refused.
 */

const USAGE = `Use one of these:
  pnpm catalogue import "C:\\path\\to\\file.xlsx"
  pnpm catalogue show GB              (show a country's courses to students)
  pnpm catalogue show GB --level masters
  pnpm catalogue hide GB              (hide them again)
Levels: ${LEVELS.join(", ")}`;

export type Command = { kind: "import"; file: string } | { kind: "visibility"; selection: VisibilitySelection };
export type Outcome = "done" | "done-with-failures" | "nothing-to-do" | "stopped";
export type RunOptions = {
  uri: string;
  now: () => Date;
  /** Rest between batches, so the site stays quick for students while this runs. */
  pauseMs: number;
  print: (line: string) => void;
  /** The person's answer to the confirmation question; "" when nobody can answer. */
  ask: (question: string) => Promise<string>;
};

export function parseArgs(args: readonly string[]): Command {
  const [command, target, ...rest] = args;
  if (command === "import" && target && rest.length === 0) {
    if (!/\.xlsx$/i.test(target)) throw new Error("The file must be an Excel workbook ending in .xlsx.");
    return { kind: "import", file: target };
  }
  if ((command === "show" || command === "hide") && target && (rest.length === 0 || (rest.length === 2 && rest[0] === "--level"))) {
    const selection = visibilitySelection.safeParse({ country: target.trim().toUpperCase(), level: rest[1] ?? null, active: command === "show" });
    if (selection.success) return { kind: "visibility", selection: selection.data };
  }
  throw new Error(USAGE);
}

export type Privilege = { resource: { db?: string; collection?: string; anyResource?: boolean }; actions: readonly string[] };

const NEEDED: Record<string, readonly string[]> = { courses: ["find", "insert", "update"], universities: ["find", "insert", "update"], auditLog: ["insert"] };
const DATA_ACTIONS = new Set(["find", "insert", "update", "remove", "dropCollection", "dropDatabase", "anyAction"]);

/** Why this database login can't be used: it can do more, or less, than the catalogue needs. */
export function loginProblem(privileges: readonly Privilege[], database: string): string | null {
  const more = privileges.some(({ resource, actions }) => {
    const risky = actions.filter((action) => DATA_ACTIONS.has(action));
    if (risky.length === 0) return false;
    const allowed = resource.db === database && resource.collection ? NEEDED[resource.collection] : undefined;
    return !allowed || risky.some((action) => !allowed.includes(action));
  });
  if (more) return "This database login can do more than the catalogue needs. Ask Ibrahim for the catalogue-only login; nothing was read or written.";
  for (const [collection, actions] of Object.entries(NEEDED)) {
    const granted = new Set(privileges.filter(({ resource }) => resource.db === database && resource.collection === collection).flatMap((privilege) => privilege.actions));
    const missing = actions.filter((action) => !granted.has(action));
    if (missing.length > 0) return `This database login can't ${missing.join(" or ")} in "${collection}". Ask Ibrahim to check its role in Atlas.`;
  }
  return null;
}

/** The login's own name, taken from the database rather than typed, so the audit log can be trusted. */
async function checkLogin(database: string): Promise<string> {
  const status = await mongoose.connection.db?.command({ connectionStatus: 1, showPrivileges: true });
  const info = status?.authInfo as { authenticatedUsers?: { user: string }[]; authenticatedUserPrivileges?: Privilege[] } | undefined;
  const user = info?.authenticatedUsers?.[0]?.user;
  if (!user) throw new Error("The link has no database login in it. Ask Ibrahim for the catalogue-only link.");
  const problem = loginProblem(info?.authenticatedUserPrivileges ?? [], database);
  if (problem) throw new Error(problem);
  return user;
}

const JOB = { type: "system", job: "catalogue-laptop" } as const;
const number = (value: number) => value.toLocaleString("en-GB");
const plural = (count: number, one: string, many: string) => `${number(count)} ${count === 1 ? one : many}`;
const countsLine = (name: string, counts: StatusCounts) => `${name}: ${number(counts.new)} new, ${number(counts.updated)} changed, ${number(counts.unchanged)} unchanged, ${number(counts.error)} with problems`;
const SAMPLE = 20;

type Session = RunOptions & { database: string; by: string };

/** True only when the database's own name is typed: "yes" typed out of habit isn't enough. */
async function confirmed({ ask, print, database }: Session): Promise<boolean> {
  const answer = await ask(`\nType ${database} and press Enter to go ahead, or just press Enter to stop: `);
  if (answer.trim() === database) return true;
  print("Stopped. Nothing was written.");
  return false;
}

const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));

function readWorkbook(file: string): { path: string; fileName: string; bytes: Uint8Array } {
  const path = resolve(file);
  const size = statSync(path, { throwIfNoEntry: false })?.size;
  if (size === undefined) throw new Error(`Can't find the file: ${path}`);
  if (size > MAX_IMPORT_BYTES) throw new Error("The file is too large.");
  return { path, fileName: basename(path), bytes: readFileSync(path) };
}

async function importCatalogue(file: string, session: Session): Promise<Outcome> {
  const { print, now } = session;
  const { path, fileName, bytes } = readWorkbook(file);
  print(`File: ${fileName}. Comparing it with the catalogue…`);
  const { plan, countries } = await planCatalogue(readXlsx(bytes, CATALOGUE_SHEETS), now().toISOString().slice(0, 10), newId);

  print(`\nPREVIEW (countries: ${countries.map((code) => COUNTRY_NAMES[code] ?? code).join(", ") || "none"})`);
  print(countsLine("Universities", plan.counts.universities));
  print(countsLine("Courses", plan.counts.courses));
  for (const notice of plan.notices) print(`Note: ${notice}`);
  const changes = plan.rows.filter((row) => row.status === "new" || row.status === "updated");
  if (changes.length > 0) print(`\nFirst ${Math.min(SAMPLE, changes.length)} of ${number(changes.length)} changes:`);
  for (const row of changes.slice(0, SAMPLE)) print(`  ${row.sheet} row ${row.row}: ${row.label} (${row.status === "new" ? "new" : row.changes.join(", ")})`);
  if (plan.issues.length > 0) {
    const report = join(dirname(path), `${fileName.replace(/\.xlsx$/i, "")}-problems.csv`);
    writeFileSync(report, issuesCsv(plan.issues));
    print(`\n${plural(plan.issues.length, "problem", "problems")} found. Rows with a problem are skipped. Full list: ${report}`);
  }
  const total = plan.universityOps.length + plan.courseOps.length;
  if (total === 0) {
    print("\nThere is nothing to change. Nothing was written.");
    return "nothing-to-do";
  }
  if (!(await confirmed(session))) return "stopped";

  const updatedBy = `laptop:${session.by}`;
  const audit = { actor: JOB, targetType: "catalogue_import", targetId: randomUUID() };
  const about = { by: session.by, fileName, fileHash: createHash("sha256").update(bytes).digest("hex"), counts: plan.counts };
  // The audit entry goes first: if it can't be written, nothing else is.
  await recordAudit({ ...audit, action: "universities.catalogue_import_started", after: about });
  let done = 0;
  let failedWrites = 0;
  const advance = async (items: number, failed: number) => {
    done += items;
    failedWrites += failed;
    print(`  ${number(done)} of ${number(total)}`);
    await rest(session.pauseMs);
  };
  // Universities first: a course needs its university to exist.
  for (const items of chunk(plan.universityOps, OPS_PER_CHUNK)) await advance(items.length, await applyUniversities(items, updatedBy, now()));
  for (const items of chunk(plan.courseOps, OPS_PER_CHUNK)) await advance(items.length, await applyCourses(items, updatedBy, now()));
  await recordAudit({ ...audit, action: "universities.catalogue_imported", after: { ...about, failedWrites } });
  if (failedWrites > 0) {
    print(`\nFinished, but ${plural(failedWrites, "row", "rows")} couldn't be saved. Run the same command again: it only does what is left.`);
    return "done-with-failures";
  }
  print("\nFinished. The cost guide can show the old figures for a few hours.");
  return "done";
}

async function changeVisibility(selection: VisibilitySelection, session: Session): Promise<Outcome> {
  const { print, now } = session;
  const counts = await countVisibility(selection);
  const where = `${COUNTRY_NAMES[selection.country] ?? selection.country}, ${selection.level ? LEVEL_LABELS[selection.level] : "all levels"}`;
  const state = selection.active ? "shown to" : "hidden from";
  print(`\nPREVIEW (${where})`);
  print(`${plural(counts.courses, "course", "courses")} would be ${state} students. ${number(counts.alreadyThere)} already ${counts.alreadyThere === 1 ? "is" : "are"}.`);
  if (counts.universitiesToSwitchOn > 0) print(`${plural(counts.universitiesToSwitchOn, "university", "universities")} would be switched on too.`);
  if (counts.courses === 0) {
    print("There is nothing to change. Nothing was written.");
    return "nothing-to-do";
  }
  if (!(await confirmed(session))) return "stopped";

  const audit = { actor: JOB, targetType: "catalogue_visibility", targetId: randomUUID() };
  await recordAudit({ ...audit, action: "universities.visibility_started", after: { by: session.by, ...counts } });
  let lastId: string | null = null;
  let courses = 0;
  let universitiesSwitchedOn = 0;
  for (;;) {
    const batch = await switchNextBatch(selection, lastId, `laptop:${session.by}`, now);
    if (!batch) break;
    lastId = batch.lastId;
    courses += batch.courses;
    universitiesSwitchedOn += batch.universities;
    print(`  ${number(courses)} of ${number(counts.courses)}`);
    await rest(session.pauseMs);
  }
  await recordAudit({ ...audit, action: "universities.visibility_changed", after: { by: session.by, ...selection, courses, universitiesSwitchedOn } });
  print(`\nFinished: ${plural(courses, "course is", "courses are")} now ${state} students.`);
  return "done";
}

/** Connects with the catalogue-only login, previews, asks, and only then writes. */
export async function runCatalogue(command: Command, options: RunOptions): Promise<Outcome> {
  // No index or collection building: the login isn't allowed to, and indexes ship with the site.
  await mongoose.connect(options.uri, { autoIndex: false, autoCreate: false, maxPoolSize: 2, serverSelectionTimeoutMS: 15_000 });
  try {
    const database = mongoose.connection.name;
    const by = await checkLogin(database);
    options.print(`Database: ${database}, signed in as ${by}`);
    const session: Session = { ...options, database, by };
    return command.kind === "import" ? await importCatalogue(command.file, session) : await changeVisibility(command.selection, session);
  } finally {
    await mongoose.connection.close();
  }
}

async function askInTerminal(question: string): Promise<string> {
  // Only a person at a keyboard can confirm: piped or scheduled runs stop at the preview.
  if (!process.stdin.isTTY) return "";
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await terminal.question(question);
  } finally {
    terminal.close();
  }
}

async function main(): Promise<void> {
  const command = parseArgs(process.argv.slice(2));
  const uri = process.env.CATALOGUE_DB_URL?.trim();
  if (!uri) throw new Error("CATALOGUE_DB_URL is missing. Put it in a file called .env.catalogue in this folder (see docs/CATALOGUE_FROM_LAPTOP.md).");
  const outcome = await runCatalogue(command, { uri, now: () => new Date(), pauseMs: 250, print: (line) => console.log(line), ask: askInTerminal });
  if (outcome === "done-with-failures") process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    // Show the message only: driver errors can carry connection details.
    console.error(error instanceof Error ? error.message.replace(/mongodb(\+srv)?:\/\/\S+/g, "<link hidden>") : "Failed.");
    process.exit(1);
  });
}
