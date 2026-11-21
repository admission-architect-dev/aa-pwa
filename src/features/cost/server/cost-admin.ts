import "server-only";

import { updateTag } from "next/cache";
import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db/connect";
import { AppError, type ErrorDetail } from "@/lib/errors/app-error";

import { UK_COST_STRUCTURE } from "../constants/cost.constants";
import { saveCostDraftSchema, type SaveCostDraftInput } from "../schemas/cost.schema";
import type { CostQuestion } from "../types/cost.types";
import { minorToPounds, poundsToMinor } from "../utils/money";
import { type CostRateTable, CostRateTableModel } from "./cost-rate-table.model";
import { COST_RATES_CACHE_TAG } from "./cost-queries";
import { findActiveTable } from "./cost-service";

const { country, currency, cityTiers, categories, questions: STRUCTURE } = UK_COST_STRUCTURE;
const COUNTRY_TIME_ZONE = "Asia/Karachi";
const STALE_EDITOR = "These rates changed since you opened this page. Reload it and check the amounts.";

export type CostEditorData = {
  hasDraft: boolean;
  draftUpdatedAt: string | null;
  latestVersion: number | null;
  liveVersion: number | null;
  /** A published version waiting for its date. */
  scheduledVersion: number | null;
  scheduledDate: string | null;
  sourceNote: string;
  effectiveDate: string;
  /** "question:option:tier" → pounds as text. */
  amounts: Record<string, string>;
};

const cellKey = (question: string, option: string, tier: string) => `${question}:${option}:${tier}`;

function allCellKeys(): string[] {
  return STRUCTURE.flatMap((question) => question.options.flatMap((option) => cityTiers.map((tier) => cellKey(question.key, option.key, tier.key))));
}

/** Calendar date in Pakistan time, where the team works, as YYYY-MM-DD. */
function localDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: COUNTRY_TIME_ZONE }).format(date);
}

function requireUser(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

function amountsFrom(table: Pick<CostRateTable, "questions">): Record<string, string> {
  const amounts: Record<string, string> = {};
  for (const question of table.questions) {
    for (const option of question.options) {
      for (const [tier, minor] of Object.entries(option.amountsMinor)) amounts[cellKey(question.key, option.key, tier)] = minorToPounds(minor);
    }
  }
  return amounts;
}

/** The draft if there is one, otherwise a new draft starting from the latest published amounts. */
export async function getCostEditor(now: Date): Promise<CostEditorData> {
  const [draft, latest, live] = await Promise.all([
    CostRateTableModel.findOne({ country, status: "draft" }).lean(),
    CostRateTableModel.findOne({ country, status: "published" }).sort({ version: -1 }).lean(),
    findActiveTable(country, { now: () => now }),
  ]);
  const source = draft ?? latest;
  const scheduled = latest?.effectiveFrom && latest.effectiveFrom.getTime() > now.getTime() ? latest : null;
  // Only cells still in the calculator: a renamed option must not block every later save.
  const known = new Set(allCellKeys());
  const stored = source ? amountsFrom(source) : {};
  return {
    hasDraft: Boolean(draft),
    draftUpdatedAt: draft?.updatedAt.toISOString() ?? null,
    latestVersion: latest?.version ?? null,
    liveVersion: live?.version ?? null,
    scheduledVersion: scheduled?.version ?? null,
    scheduledDate: scheduled?.effectiveFrom ? localDate(scheduled.effectiveFrom) : null,
    sourceNote: draft?.sourceNote ?? "",
    effectiveDate: draft?.effectiveFrom ? localDate(draft.effectiveFrom) : localDate(now),
    amounts: Object.fromEntries(Object.entries(stored).filter(([key]) => known.has(key))),
  };
}

/** Turns editor text into stored questions; every problem is reported on its own cell. */
function buildQuestions(input: SaveCostDraftInput): CostQuestion[] {
  const known = new Set(allCellKeys());
  const problems: ErrorDetail[] = [];
  for (const key of Object.keys(input.amounts)) {
    if (!known.has(key)) problems.push({ field: `amounts.${key}`, code: "unknown_option", message: "This option isn't in the calculator" });
  }
  const questions = STRUCTURE.map((question) => ({
    key: question.key,
    label: question.label,
    category: question.category,
    options: question.options.map((option) => {
      const amountsMinor: Record<string, number> = {};
      for (const tier of cityTiers) {
        const key = cellKey(question.key, option.key, tier.key);
        const text = Object.hasOwn(input.amounts, key) ? input.amounts[key] : undefined;
        if (!text) continue;
        const minor = poundsToMinor(text);
        if (minor === null) problems.push({ field: `amounts.${key}`, code: "invalid_amount", message: "Use pounds and pence, e.g. 120.50" });
        else amountsMinor[tier.key] = minor;
      }
      return { key: option.key, label: option.label, amountsMinor };
    }),
  }));
  if (problems.length > 0) throw new AppError("VALIDATION_FAILED", "Some amounts aren't valid.", problems);
  return questions;
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

export const saveCostDraftDefinition = {
  name: "cost.save-draft",
  access: { kind: "permission", permission: "cost-rates:manage" },
  input: saveCostDraftSchema,
  handler: async (input, ctx) => {
    const user = requireUser(ctx.user);
    const questions = buildQuestions(input);
    const effectiveFrom = input.effectiveDate ? new Date(`${input.effectiveDate}T00:00:00+05:00`) : null;
    const latest = await CostRateTableModel.findOne({ country, status: "published" }, { version: 1 }).sort({ version: -1 }).lean();
    if ((latest?.version ?? null) !== input.baseVersion) throw new AppError("INVALID_STATE", STALE_EDITOR);
    const fields = { currency, cityTiers: [...cityTiers], categories: [...categories], questions, sourceNote: input.sourceNote, effectiveFrom };
    let draftId: string;
    let draftUpdatedAt: Date;
    if (input.baseDraftUpdatedAt) {
      const draft = await CostRateTableModel.findOneAndUpdate(
        { country, status: "draft", updatedAt: new Date(input.baseDraftUpdatedAt) },
        { $set: fields },
        { returnDocument: "after", lean: true },
      );
      if (!draft) throw new AppError("INVALID_STATE", STALE_EDITOR);
      draftId = draft._id;
      draftUpdatedAt = draft.updatedAt;
    } else {
      try {
        const draft = await CostRateTableModel.create({ country, status: "draft" as const, ...fields });
        draftId = draft._id;
        draftUpdatedAt = draft.updatedAt;
      } catch (error) {
        // Someone else started a draft after this page loaded (one-draft index).
        if (isDuplicateKey(error)) throw new AppError("INVALID_STATE", STALE_EDITOR);
        throw error;
      }
    }
    await recordAudit({ actor: actorOf(user), action: "cost.draft_saved", targetType: "costRateTable", targetId: draftId, meta: ctx.meta });
    return { draftUpdatedAt: draftUpdatedAt.toISOString() };
  },
} satisfies GuardDefinition<typeof saveCostDraftSchema, { draftUpdatedAt: string }>;

function publishProblems(draft: CostRateTable, now: Date): ErrorDetail[] {
  const problems: ErrorDetail[] = [];
  if (!draft.sourceNote) problems.push({ field: "sourceNote", code: "required", message: "Say where these rates came from" });
  if (!draft.effectiveFrom) problems.push({ field: "effectiveDate", code: "required", message: "Choose an effective date" });
  else if (localDate(draft.effectiveFrom) < localDate(now)) problems.push({ field: "effectiveDate", code: "in_past", message: "Use today or a later date" });
  const present = new Set(Object.keys(amountsFrom(draft)));
  for (const key of allCellKeys()) {
    if (!present.has(key)) problems.push({ field: `amounts.${key}`, code: "required", message: "Enter an amount" });
  }
  return problems;
}

const publishSchema = z.object({ draftUpdatedAt: z.iso.datetime(), baseVersion: z.number().int().min(1).nullable() });

export const publishCostDraftDefinition = {
  name: "cost.publish",
  access: { kind: "permission", permission: "cost-rates:manage" },
  input: publishSchema,
  handler: async (input, ctx) => {
    const user = requireUser(ctx.user);
    const now = ctx.deps.clock.now();
    const version = await withTransaction(async (session) => {
      const draft = await CostRateTableModel.findOne({ country, status: "draft" }).session(session).lean();
      if (!draft) throw new AppError("INVALID_STATE", "There's no draft to publish. It may already be published.");
      // Publish exactly what this person reviewed, not someone else's later edit.
      if (draft.updatedAt.toISOString() !== input.draftUpdatedAt) {
        throw new AppError("INVALID_STATE", "Someone else changed this draft. Reload it and check the amounts.");
      }
      const problems = publishProblems(draft, now);
      if (problems.length > 0) throw new AppError("VALIDATION_FAILED", "This draft isn't ready to publish.", problems);
      const latest = await CostRateTableModel.findOne({ country, status: "published" }).sort({ version: -1 }).session(session).lean();
      if ((latest?.version ?? null) !== input.baseVersion) throw new AppError("INVALID_STATE", STALE_EDITOR);
      const next = (latest?.version ?? 0) + 1;
      const published = await CostRateTableModel.updateOne(
        { _id: draft._id, status: "draft" },
        { $set: { status: "published", version: next, publishedBy: user.id, publishedAt: now } },
        { session },
      );
      if (published.modifiedCount !== 1) throw new AppError("INVALID_STATE", "This draft was already published.");
      await recordAudit(
        {
          actor: actorOf(user),
          action: "cost.published",
          targetType: "costRateTable",
          targetId: draft._id,
          meta: ctx.meta,
          before: { version: latest?.version ?? null },
          after: { version: next, effectiveFrom: draft.effectiveFrom?.toISOString() ?? null },
        },
        session,
      );
      return next;
    });
    updateTag(COST_RATES_CACHE_TAG);
    return { version };
  },
} satisfies GuardDefinition<typeof publishSchema, { version: number }>;
