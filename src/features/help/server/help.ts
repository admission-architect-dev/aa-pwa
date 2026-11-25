import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { putFile, readFile } from "@/lib/storage/file-store";
import { HOUR_MS } from "@/lib/time/clock";

import { AUDIENCES_FOR_ROLE, DEFAULT_TIPS, GUIDE_AUDIENCE_KEYS, type GuideAudience, walkthroughFor } from "../help-content";
import { HelpGuideModel, type HelpGuideRecord, HelpTipModel, WalkthroughModel } from "./help.model";

function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

export const MAX_GUIDE_BYTES = 20 * 1024 * 1024;

// ─── Guides (HELP-01) ──────────────────────────────────────────────────────

export const guideUploadInput = z.object({
  audience: z.enum(GUIDE_AUDIENCE_KEYS),
  task: z.string().trim().regex(/^[a-z0-9-]{2,40}$/).optional(),
  title: z.string().trim().min(3).max(120),
  version: z.string().trim().regex(/^\d+(\.\d+){0,2}$/, "Use a version like 1.2"),
  appVersion: z.string().trim().regex(/^[\w.-]{1,40}$/, "Use the release name, e.g. 2026.12.1"),
  body: z.instanceof(Uint8Array),
});

/** A Content Editor uploads a new version; the previous one for the same audience and task is archived. */
export const uploadGuideDefinition = {
  name: "help.guide-upload",
  access: { kind: "permission", permission: "content:manage" },
  input: guideUploadInput,
  rateLimit: { limit: 30, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const bytes = input.body;
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_GUIDE_BYTES) throw new AppError("FILE_TOO_LARGE", "Guides can be up to 20 MB.");
    if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") throw new AppError("VALIDATION_FAILED", "Guides must be PDF files.", [{ field: "body", code: "not_pdf", message: "Upload a PDF." }]);
    const task = input.task ?? null;
    const fileId = await putFile(bytes, { ownerId: "help", kind: "help-guide", contentType: "application/pdf" }, `${input.audience}-${task ?? "guide"}-${input.version}.pdf`);
    const now = ctx.deps.clock.now();
    await HelpGuideModel.updateMany({ audience: input.audience, task, archived: false }, { $set: { archived: true } });
    const [guide] = await HelpGuideModel.create([{ audience: input.audience, task, title: input.title, version: input.version, appVersion: input.appVersion, fileId, size: bytes.byteLength, archived: false, createdBy: user.id, createdAt: now }]);
    if (!guide) throw new Error("Guide not saved");
    await recordAudit({ actor: actorOf(user), action: "help.guide_uploaded", targetType: "helpGuide", targetId: guide._id, meta: ctx.meta, after: { audience: input.audience, task, version: input.version, appVersion: input.appVersion } });
    return { guideId: guide._id };
  },
} satisfies GuardDefinition<typeof guideUploadInput, { guideId: string }>;

export type GuideView = { id: string; audience: GuideAudience; task: string | null; title: string; version: string; appVersion: string; size: number; createdAt: string; archived: boolean };

const toView = (guide: HelpGuideRecord): GuideView => ({ id: guide._id, audience: guide.audience, task: guide.task, title: guide.title, version: guide.version, appVersion: guide.appVersion, size: guide.size, createdAt: guide.createdAt.toISOString(), archived: guide.archived });

/** The latest guide per task for the audiences a role may read. */
export async function guidesFor(role: string): Promise<GuideView[]> {
  const audiences = AUDIENCES_FOR_ROLE[role] ?? [];
  const guides = await HelpGuideModel.find({ audience: op({ $in: audiences }), archived: false }).sort({ audience: 1, task: 1 }).lean<HelpGuideRecord[]>();
  return guides.map(toView);
}

export async function allGuides(): Promise<GuideView[]> {
  return (await HelpGuideModel.find({}).sort({ createdAt: -1 }).limit(300).lean<HelpGuideRecord[]>()).map(toView);
}

const downloadInput = z.object({ guideId: z.uuid() });

/** Anyone signed in may read their role's guides (archived versions only by Content Editors). */
export const downloadGuideDefinition = {
  name: "help.guide-download",
  access: { kind: "authenticated" },
  input: downloadInput,
  rateLimit: { limit: 120, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const guide = await HelpGuideModel.findById(input.guideId).lean<HelpGuideRecord>();
    const editor = user.permissions.has("content:manage");
    if (!guide || (!editor && (guide.archived || !(AUDIENCES_FOR_ROLE[user.role] ?? []).includes(guide.audience)))) throw new AppError("NOT_FOUND", "Guide not found.");
    const file = await readFile(guide.fileId);
    if (!file) throw new AppError("NOT_FOUND", "Guide not found.");
    return { bytes: file.bytes, filename: `${guide.title.replace(/[^\w-]+/g, "-").slice(0, 60)}-v${guide.version}.pdf` };
  },
} satisfies GuardDefinition<typeof downloadInput, { bytes: Uint8Array; filename: string }>;

// ─── Tips (HELP-03) ────────────────────────────────────────────────────────

export type Tip = { key: string; label: string; text: string; changed: boolean };

export async function allTips(): Promise<Tip[]> {
  const stored = await HelpTipModel.find({}).lean();
  return Object.entries(DEFAULT_TIPS).map(([key, tip]) => {
    const custom = stored.find((record) => record._id === key);
    return { key, label: tip.label, text: custom?.text ?? tip.text, changed: Boolean(custom) };
  });
}

export async function tipText(key: string): Promise<string | null> {
  if (!Object.hasOwn(DEFAULT_TIPS, key)) return null;
  return (await HelpTipModel.findById(key).lean())?.text ?? DEFAULT_TIPS[key]!.text;
}

const tipInput = z.object({ key: z.string().trim().max(40), text: z.string().trim().min(10).max(600) });

export const saveTipDefinition = {
  name: "help.tip-save",
  access: { kind: "permission", permission: "content:manage" },
  input: tipInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (!Object.hasOwn(DEFAULT_TIPS, input.key)) throw new AppError("NOT_FOUND", "No tip with that key.");
    await HelpTipModel.updateOne({ _id: input.key }, { $set: { text: input.text, updatedBy: user.id, updatedAt: ctx.deps.clock.now() } }, { upsert: true });
    await recordAudit({ actor: actorOf(user), action: "help.tip_saved", targetType: "helpTip", targetId: input.key, meta: ctx.meta });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof tipInput, { ok: true }>;

// ─── Walkthrough (HELP-03) ─────────────────────────────────────────────────

/** True the first time a person signs in to a role's area (until they finish or skip). */
export async function shouldShowWalkthrough(user: SessionUser): Promise<boolean> {
  const walkthrough = walkthroughFor(user.role);
  if (!walkthrough) return false;
  return !(await WalkthroughModel.exists({ _id: user.id, "completed.key": walkthrough.key }));
}

const noInput = z.object({});

export const completeWalkthroughDefinition = {
  name: "help.walkthrough-complete",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = signedIn(ctx.user);
    const walkthrough = walkthroughFor(user.role);
    if (!walkthrough) return { ok: true as const };
    await WalkthroughModel.updateOne({ _id: user.id, "completed.key": op({ $ne: walkthrough.key }) }, { $push: { completed: { key: walkthrough.key, at: ctx.deps.clock.now() } } }, { upsert: true }).catch((error: unknown) => {
      // Already completed (the upsert hit the existing record): nothing to do.
      if (!(error instanceof Error && "code" in error && error.code === 11000)) throw error;
    });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof noInput, { ok: true }>;
