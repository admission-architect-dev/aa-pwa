import "server-only";

import { z } from "zod";

import { hasEntitlement, liveEntitlements } from "@/features/payments/server/entitlements";
import { EntitlementModel } from "@/features/payments/server/payment.model";
import { SpeakingAttemptModel } from "@/features/speaking-ai/server/speaking.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { UserModel } from "@/lib/auth/user.model";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { DISPLAY_TIME_ZONE } from "@/lib/time/format-date";
import { addDays, localToUtc, toLocalParts } from "@/lib/time/zoned";

import { EXAM_LIST, type ExamKey } from "../constants/engine.constants";
import { ExamAttemptModel, type FormRecord, TestFormModel } from "./engine.model";

/**
 * Who may open the tests after practice test 1 (owner, 24 Dec 2026). Access is the
 * `mock_premium` entitlement with the exam as its scope, so it opens that exam only.
 * Access that names no exam (older premium) opens every exam's tests, and nothing
 * else: the AI tutor and Speaking practice have their own premium.
 */
const opens = (scope: string | null, exam: ExamKey) => scope === exam || !(EXAM_LIST as readonly (string | null)[]).includes(scope);

/** The same rule as a database filter: anything except another exam's access. */
export const examScope = (exam: ExamKey) => op({ $nin: EXAM_LIST.filter((other) => other !== exam) });

export type TestAccess = { until: Date | null };

/** This student's live access, asked per exam. `until: null` never ends. */
export async function testAccessFor(userId: string, now: Date): Promise<(exam: ExamKey) => TestAccess | null> {
  const live = await liveEntitlements(userId, "mock_premium", now);
  return (exam) => {
    const ends = live.filter((entitlement) => opens(entitlement.scope, exam)).map((entitlement) => entitlement.expiresAt);
    if (ends.length === 0) return null;
    return { until: ends.includes(null) ? null : new Date(Math.max(...ends.map((end) => end?.getTime() ?? 0))) };
  };
}

/** The one attempt each person gets at a test. An Admin's "one more attempt" clears it and keeps the old attempt. */
export const attemptKey = (userId: string, formKey: string) => `${userId}:${formKey}`;

/** Someone who has started a test may finish all of it, Speaking included, even if their access has ended. */
export async function hasStartedTest(userId: string, formKey: string): Promise<boolean> {
  const freeKey = attemptKey(userId, formKey);
  const [exam, speaking] = await Promise.all([ExamAttemptModel.exists({ freeKey }), SpeakingAttemptModel.exists({ freeKey })]);
  return Boolean(exam ?? speaking);
}

export async function canTakeTest(userId: string, form: Pick<FormRecord, "free" | "beta" | "exam" | "formKey">, now: Date): Promise<boolean> {
  return form.free || (await hasEntitlement(userId, "mock_premium", now, examScope(form.exam))) || (form.beta && (await hasStartedTest(userId, form.formKey)));
}

// ─── Admin > Users > a student ─────────────────────────────────────────────

/** Access lasts to the end of its last day in Pakistan, so that day is the one to show. */
export const lastDayOf = (expiresAt: Date): string => toLocalParts(new Date(expiresAt.getTime() - 1), DISPLAY_TIME_ZONE).date;

export type AdminTestAccess = {
  access: { exam: ExamKey | null; lastDay: string | null; removable: boolean }[];
  tests: { formKey: string; title: string; attempts: number; state: "in_progress" | "finished" | "can_start" }[];
  today: string;
};

/** Current access and every practice test this student has started. Call only after checking account:manage. */
export async function getAdminTestAccess(userId: string, now: Date): Promise<AdminTestAccess> {
  const [live, exams, speaking] = await Promise.all([
    liveEntitlements(userId, "mock_premium", now),
    ExamAttemptModel.find({ userId, beta: true }, { formId: 1, formKey: 1, status: 1, freeKey: 1 }).lean(),
    SpeakingAttemptModel.find({ userId, formId: op({ $ne: null }) }, { formId: 1, status: 1, freeKey: 1 }).lean(),
  ]);
  const forms = await TestFormModel.find({ _id: op({ $in: [...new Set([...exams, ...speaking].map((attempt) => attempt.formId ?? ""))] }), beta: true }, { formKey: 1, title: 1 }).sort({ exam: 1, title: 1 }).lean();
  return {
    today: toLocalParts(now, DISPLAY_TIME_ZONE).date,
    access: live.map((entitlement) => ({
      exam: EXAM_LIST.find((exam) => exam === entitlement.scope) ?? null,
      lastDay: entitlement.expiresAt ? lastDayOf(entitlement.expiresAt) : null,
      removable: entitlement.sourceOrderId === null && EXAM_LIST.some((exam) => exam === entitlement.scope),
    })),
    tests: forms.map((form) => {
      const written = exams.filter((attempt) => attempt.formId === form._id);
      const spoken = speaking.filter((attempt) => attempt.formId === form._id);
      const finished = written.some((attempt) => attempt.freeKey && attempt.status !== "in_progress") || spoken.some((attempt) => attempt.freeKey && attempt.status !== "recording");
      return {
        formKey: form.formKey,
        title: form.title,
        attempts: Math.max(written.length, spoken.length),
        state: written.some((attempt) => attempt.status === "in_progress") ? "in_progress" : finished ? "finished" : "can_start",
      };
    }),
  };
}

async function studentFor(userId: string): Promise<void> {
  const target = await UserModel.findById(userId, { role: 1 }).lean();
  if (!target) throw new AppError("NOT_FOUND", "User not found.");
  if (target.role !== "student") throw new AppError("INVALID_STATE", "Only students can have practice test access.");
}

const USER_ID = z.string().trim().min(1).max(64);
const giveSchema = z.object({ userId: USER_ID, exam: z.enum(EXAM_LIST), lastDay: z.iso.date("Choose an end date") });
const manual = (userId: string, exam: ExamKey) => ({ userId, featureKey: "mock_premium" as const, scope: exam, sourceOrderId: null, revokedAt: null });

/** Opens one exam's tests until the end of the chosen day. Giving it again changes the end date. */
export const giveTestAccessDefinition = {
  name: "admin.test-access-give",
  access: { kind: "permission", permission: "account:manage" },
  input: giveSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const expiresAt = localToUtc(addDays(input.lastDay, 1), "00:00", DISPLAY_TIME_ZONE);
    if (!expiresAt || expiresAt <= now) throw new AppError("VALIDATION_FAILED", "The end date can't be in the past.", [{ field: "lastDay", code: "invalid", message: "The end date can't be in the past." }]);
    await studentFor(input.userId);
    const before = await withTransaction(async (session) => {
      const old = await EntitlementModel.findOne({ ...manual(input.userId, input.exam), expiresAt: op({ $gt: now }) }, { expiresAt: 1 }).sort({ expiresAt: -1 }).session(session).lean();
      await EntitlementModel.updateMany(manual(input.userId, input.exam), { $set: { revokedAt: now } }, { session });
      await EntitlementModel.create([{ userId: input.userId, featureKey: "mock_premium", quantity: null, used: 0, scope: input.exam, startsAt: now, expiresAt, sourceOrderId: null, revokedAt: null, reminderSentAt: null, createdAt: now }], { session });
      return old?.expiresAt ? lastDayOf(old.expiresAt) : null;
    });
    await recordAudit({ actor: actorOf(user), action: "user.test_access_given", targetType: "user", targetId: input.userId, meta: ctx.meta, before: { exam: input.exam, lastDay: before }, after: { exam: input.exam, lastDay: input.lastDay } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof giveSchema, { ok: true }>;

const removeSchema = z.object({ userId: USER_ID, exam: z.enum(EXAM_LIST) });

/** Ends access an Admin gave. A test that's already started can still be finished. */
export const removeTestAccessDefinition = {
  name: "admin.test-access-remove",
  access: { kind: "permission", permission: "account:manage" },
  input: removeSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const removed = await EntitlementModel.updateMany({ ...manual(input.userId, input.exam), expiresAt: op({ $gt: now }) }, { $set: { revokedAt: now } });
    if (removed.modifiedCount === 0) throw new AppError("INVALID_STATE", "This student doesn't have this access any more.");
    await recordAudit({ actor: actorOf(user), action: "user.test_access_removed", targetType: "user", targetId: input.userId, meta: ctx.meta, before: { exam: input.exam }, after: { exam: null } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof removeSchema, { ok: true }>;

const extraSchema = z.object({ userId: USER_ID, formKey: z.string().trim().min(1).max(100) });

/**
 * One more attempt at the whole test (Speaking included). The finished attempts give
 * up their key and stay as they are, with their results; an unfinished one goes on.
 */
export const allowExtraAttemptDefinition = {
  name: "admin.test-extra-attempt",
  access: { kind: "permission", permission: "account:manage" },
  input: extraSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    await studentFor(input.userId);
    const form = await TestFormModel.findOne({ formKey: input.formKey, beta: true }, { title: 1 }).lean();
    if (!form) throw new AppError("NOT_FOUND", "Test not found.");
    const freeKey = attemptKey(input.userId, input.formKey);
    await withTransaction(async (session) => {
      if (await ExamAttemptModel.exists({ freeKey, status: "in_progress" }).session(session)) throw new AppError("INVALID_STATE", "The student is still taking this test. Wait until it's handed in.");
      const written = await ExamAttemptModel.updateMany({ freeKey }, { $set: { freeKey: null } }, { session });
      const spoken = await SpeakingAttemptModel.updateMany({ freeKey, status: op({ $ne: "recording" as const }) }, { $set: { freeKey: null } }, { session });
      if (written.modifiedCount + spoken.modifiedCount === 0) throw new AppError("INVALID_STATE", "The student can already start this test again.");
    });
    await recordAudit({ actor: actorOf(user), action: "user.test_extra_attempt", targetType: "user", targetId: input.userId, meta: ctx.meta, after: { test: form.title, formKey: input.formKey } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof extraSchema, { ok: true }>;
