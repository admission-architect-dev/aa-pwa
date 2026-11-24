import "server-only";

import { z } from "zod";

import { isAssignedMentor } from "@/features/document-vault/server/documents";
import { hasEntitlement } from "@/features/payments/server/entitlements";
import { SUBJECTS } from "@/features/university-finder/matching";
import type { GuardDefinition } from "@/lib/access/guard";
import { aiGatewayFor } from "@/lib/ai/gateway";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { AppError } from "@/lib/errors/app-error";
import { HOUR_MS } from "@/lib/time/clock";

import { suggestionsFor, TYPES } from "../careers";
import { answerProblems, bankProblems, type ItemBank, RIASEC, type RiasecScores, type RiasecType, scoreRiasec, STARTER_BANK } from "../riasec";
import { PsyBankModel, type PsyBankRecord, PsyResultModel, type PsyResultRecord } from "./psy.model";

function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

// ─── Item bank (PSY-01) ────────────────────────────────────────────────────

export async function activeBank(): Promise<ItemBank> {
  const stored = await PsyBankModel.findOne({ active: true }).lean<PsyBankRecord>();
  return stored ? { version: stored._id, items: stored.items } : STARTER_BANK;
}

async function bankByVersion(version: string): Promise<ItemBank | null> {
  if (version === STARTER_BANK.version) return STARTER_BANK;
  const stored = await PsyBankModel.findById(version).lean<PsyBankRecord>();
  return stored ? { version: stored._id, items: stored.items } : null;
}

export const bankInput = z.object({
  version: z.string().trim().regex(/^[a-z0-9.-]{2,40}$/, "Use letters, numbers, dots and dashes"),
  note: z.string().trim().max(500).default(""),
  items: z.array(z.object({ id: z.string().trim().regex(/^[a-z0-9-]{1,20}$/), type: z.enum(RIASEC), text: z.string().trim().min(3).max(300) })).min(6).max(120),
});

/** A new bank version (e.g. the validated bank from the earlier app) becomes the active one. */
export const publishBankDefinition = {
  name: "psy.bank-publish",
  access: { kind: "permission", permission: "content:manage" },
  input: bankInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const problems = bankProblems({ version: input.version, items: input.items });
    if (problems.length > 0) throw new AppError("VALIDATION_FAILED", problems[0]!, problems.map((message) => ({ field: "items", code: "invalid_bank", message })));
    if (input.version === STARTER_BANK.version || (await PsyBankModel.exists({ _id: input.version }))) throw new AppError("INVALID_STATE", "That version already exists. Use a new version name.");
    const now = ctx.deps.clock.now();
    await PsyBankModel.updateMany({ active: true }, { $set: { active: false } });
    await PsyBankModel.create([{ _id: input.version, items: input.items, active: true, note: input.note, createdBy: user.id, createdAt: now }]);
    await recordAudit({ actor: actorOf(user), action: "psy.bank_published", targetType: "psyBank", targetId: input.version, meta: ctx.meta, after: { items: input.items.length } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof bankInput, { ok: true }>;

// ─── Taking the test ───────────────────────────────────────────────────────

export const submitInput = z.object({ bankVersion: z.string().trim().max(40), answers: z.record(z.string().regex(/^[a-z0-9-]{1,20}$/), z.number()) });

export const submitTestDefinition = {
  name: "psy.submit",
  access: { kind: "authenticated" },
  input: submitInput,
  rateLimit: { limit: 10, windowMs: 24 * HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const bank = await bankByVersion(input.bankVersion);
    if (!bank) throw new AppError("INVALID_STATE", "This version of the test has changed. Please reload and start again.");
    const problems = answerProblems(bank, input.answers);
    if (problems.length > 0) throw new AppError("VALIDATION_FAILED", "Answer every statement from 1 to 5.", problems.slice(0, 10).map((message) => ({ field: "answers", code: "invalid_answer", message })));
    const result = scoreRiasec(bank, input.answers);
    const [created] = await PsyResultModel.create([{ userId: user.id, bankVersion: bank.version, answers: input.answers, scores: result.scores, percent: result.percent, code: result.code, unlockedBy: null, explanation: null, createdAt: ctx.deps.clock.now() }]);
    if (!created) throw new Error("Result not saved");
    return { resultId: created._id, code: result.code };
  },
} satisfies GuardDefinition<typeof submitInput, { resultId: string; code: string }>;

// ─── Reports (PSY-02, PSY-03) ──────────────────────────────────────────────

/** Who may unlock or read a student's full report as their counsellor. */
async function isCounsellorFor(user: SessionUser, studentId: string): Promise<boolean> {
  if (user.permissions.has("psy:unlock")) return true;
  return user.role === "mentor" && (await isAssignedMentor(user.id, studentId));
}

export type SummaryReport = { id: string; code: string; createdAt: string; top: { type: RiasecType; name: string; summary: string }[]; full: false };
export type FullReport = Omit<SummaryReport, "full"> & {
  full: true;
  percent: RiasecScores;
  careers: string[];
  subjects: { key: string; label: string }[];
  explanation: string | null;
};

function topOf(code: string): SummaryReport["top"] {
  return (code.split("") as RiasecType[]).map((type) => ({ type, name: TYPES[type].name, summary: TYPES[type].summary }));
}

/** The full report is only built when allowed: the summary never carries the hidden fields. */
async function reportFor(result: PsyResultRecord, full: boolean): Promise<SummaryReport | FullReport> {
  const base = { id: result._id, code: result.code, createdAt: result.createdAt.toISOString(), top: topOf(result.code) };
  if (!full) return { ...base, full: false };
  const { careers, subjects } = suggestionsFor(result.code);
  return { ...base, full: true, percent: { ...result.percent }, careers, subjects: subjects.map((key) => ({ key, label: SUBJECTS[key].label })), explanation: result.explanation };
}

export async function canSeeFull(user: SessionUser, result: Pick<PsyResultRecord, "userId" | "unlockedBy">, now: Date): Promise<boolean> {
  if (result.unlockedBy) return result.userId === user.id || (await isCounsellorFor(user, result.userId));
  if (result.userId === user.id) return hasEntitlement(user.id, "psy_full_report", now);
  return isCounsellorFor(user, result.userId);
}

const resultIdInput = z.object({ resultId: z.uuid() });

/** PSY-03: the API never returns the full report without the entitlement or an unlock. */
export const getReportDefinition = {
  name: "psy.report",
  access: { kind: "authenticated" },
  input: resultIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const result = await PsyResultModel.findById(input.resultId).lean<PsyResultRecord>();
    if (!result || (result.userId !== user.id && !(await isCounsellorFor(user, result.userId)))) throw new AppError("NOT_FOUND", "Result not found.");
    return reportFor(result, await canSeeFull(user, result, ctx.deps.clock.now()));
  },
} satisfies GuardDefinition<typeof resultIdInput, SummaryReport | FullReport>;

export async function latestReport(user: SessionUser, studentId: string, now: Date): Promise<SummaryReport | FullReport | null> {
  const result = await PsyResultModel.findOne({ userId: studentId }).sort({ createdAt: -1 }).lean<PsyResultRecord>();
  if (!result) return null;
  if (result.userId !== user.id && !(await isCounsellorFor(user, result.userId))) return null;
  return reportFor(result, await canSeeFull(user, result, now));
}

/** A counsellor unlocks the full report for the student (PSY-03). */
export const unlockReportDefinition = {
  name: "psy.unlock",
  access: { kind: "authenticated" },
  input: resultIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const result = await PsyResultModel.findById(input.resultId).lean<PsyResultRecord>();
    if (!result || !(await isCounsellorFor(user, result.userId))) throw new AppError("NOT_FOUND", "Result not found.");
    await PsyResultModel.updateOne({ _id: result._id }, { $set: { unlockedBy: user.id } });
    await recordAudit({ actor: actorOf(user), action: "psy.report_unlocked", targetType: "psyResult", targetId: result._id, meta: ctx.meta, after: { studentId: result.userId } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof resultIdInput, { ok: true }>;

// ─── AI explanation (PSY-02) ───────────────────────────────────────────────

const explanationSchema = z.object({ code: z.string().max(3), summary: z.string().max(3000) });
const explanationJsonSchema = { type: "object", properties: { code: { type: "string" }, summary: { type: "string" } }, required: ["code", "summary"], additionalProperties: false };
export const EXPLANATION_FALLBACK = "We couldn't write a personal explanation just now. Your code and the descriptions above are your result.";

/**
 * The AI may describe the result, not change it: it must repeat the computed
 * code, and the text may not name another three-letter code. Otherwise it's
 * rejected and retried, then a plain fallback.
 */
export function explanationAgrees(summary: string, declaredCode: string, code: string): boolean {
  if (declaredCode.toUpperCase() !== code) return false;
  // Only codes written in capitals count, so ordinary words ("sea") don't trip it.
  const otherCodes = summary.match(/\b[RIASEC]{3}\b/g) ?? [];
  return otherCodes.every((candidate) => candidate === code);
}

export const explainDefinition = {
  name: "psy.explain",
  access: { kind: "authenticated" },
  input: resultIdInput,
  rateLimit: { limit: 5, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const result = await PsyResultModel.findById(input.resultId).lean<PsyResultRecord>();
    if (!result || (result.userId !== user.id && !(await isCounsellorFor(user, result.userId)))) throw new AppError("NOT_FOUND", "Result not found.");
    if (!(await canSeeFull(user, result, ctx.deps.clock.now()))) throw new AppError("ENTITLEMENT_REQUIRED", "The full report is needed for a personal explanation.");
    if (result.explanation) return { explanation: result.explanation, agreed: true };
    const { careers, subjects } = suggestionsFor(result.code);
    const payload = JSON.stringify({
      code: result.code,
      ranking: result.code.split("").map((type) => TYPES[type as RiasecType].name),
      percent: result.percent,
      careers,
      subjects: subjects.map((key) => SUBJECTS[key].label),
    });
    const ai = aiGatewayFor(ctx.deps);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      let reply: z.output<typeof explanationSchema>;
      try {
        reply = await ai.completeJson({
          system: [
            "You explain a student's RIASEC (Holland Code) career-interest result on a study-abroad platform.",
            "Use ONLY the JSON you are given. Do not change, re-rank or re-score anything. Repeat the code exactly in the code field.",
            "In 120–200 words of plain English: what the three types mean together, how the listed careers and subjects fit, and one practical next step.",
            "It's an interest profile, not an ability test: don't promise outcomes.",
          ].join("\n"),
          user: payload,
          schema: explanationSchema,
          jsonSchema: explanationJsonSchema,
          maxTokens: 600,
          requestId: `psy-explain-${result._id}-${attempt}`,
          userId: user.id,
        });
      } catch {
        throw new AppError("DEPENDENCY_UNAVAILABLE", "The explanation isn't available right now. Please try again later.");
      }
      if (explanationAgrees(reply.summary, reply.code, result.code)) {
        await PsyResultModel.updateOne({ _id: result._id }, { $set: { explanation: reply.summary.trim() } });
        return { explanation: reply.summary.trim(), agreed: true };
      }
    }
    return { explanation: EXPLANATION_FALLBACK, agreed: false };
  },
} satisfies GuardDefinition<typeof resultIdInput, { explanation: string; agreed: boolean }>;
