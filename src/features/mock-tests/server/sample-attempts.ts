import "server-only";

import { createHash, randomBytes } from "node:crypto";

import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import type { SessionUser } from "@/lib/auth/session";
import { verifyTurnstile } from "@/lib/auth/turnstile";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { CookieJar } from "@/lib/http/cookie-jar";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

import {
  GUEST_ATTEMPT_DAYS,
  SAMPLE_COOKIE,
  SAMPLE_FORM_KEY,
  SAMPLE_MINUTES,
  SAMPLE_START_LIMIT_PER_HOUR,
  SAVE_GRACE_SECONDS,
} from "../constants/mock.constants";
import { emptySchema, saveSampleAnswersSchema, startSampleSchema } from "../schemas/mock.schema";
import { type AttemptScore, scoreAttempt } from "../utils/score";
import { type MockAttempt, MockAttemptModel, MockFormModel } from "./mock.model";
import { formItems } from "./sample-reads";

const NO_ATTEMPT = "We couldn't find your test. Start it again.";
const CLOSED = "Time is up, so this answer wasn't saved.";

export function hashSampleToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

/** The caller's own attempt: by account first, then by this browser's guest cookie. */
export async function findOwnAttempt(cookies: Pick<CookieJar, "get">, user: Pick<SessionUser, "id"> | null): Promise<MockAttempt | null> {
  if (user) {
    const owned = await MockAttemptModel.findOne({ userId: user.id, formKey: SAMPLE_FORM_KEY }).lean();
    if (owned) return owned;
  }
  const token = cookies.get(SAMPLE_COOKIE);
  if (!token) return null;
  return MockAttemptModel.findOne({ tokenHash: hashSampleToken(token), userId: null }).lean();
}

/** Scores the saved answers once. A repeat, or a lost race, returns the first result. */
async function finishAttempt(attempt: MockAttempt, now: Date): Promise<MockAttempt> {
  if (attempt.status === "submitted") return attempt;
  const form = await MockFormModel.findById(attempt.formId).lean();
  if (!form) throw new Error("Attempt references a missing form");
  const items = await formItems(form);
  // Re-read, so an autosave that landed just before submit is counted.
  const latest = await MockAttemptModel.findById(attempt._id).lean();
  if (!latest) throw new AppError("NOT_FOUND", NO_ATTEMPT);
  if (latest.status === "submitted") return latest;
  const answers = Object.fromEntries(latest.answers.map((answer) => [answer.itemId, answer.value]));
  const score = scoreAttempt(items.map((item) => ({ id: item._id, type: item.type, accepted: item.accepted })), answers);
  const finished = await MockAttemptModel.findOneAndUpdate(
    { _id: attempt._id, status: "in_progress" },
    { $set: { status: "submitted", score, submittedAt: now } },
    { returnDocument: "after", lean: true },
  );
  if (finished) return finished;
  const winner = await MockAttemptModel.findById(attempt._id).lean();
  if (!winner) throw new AppError("NOT_FOUND", NO_ATTEMPT);
  return winner;
}

function isPastGrace(attempt: Pick<MockAttempt, "deadlineAt">, now: Date): boolean {
  return now.getTime() > attempt.deadlineAt.getTime() + SAVE_GRACE_SECONDS * 1000;
}

/** An attempt whose time has run out is submitted with whatever was saved (MOCK-03). */
export async function settleAttempt(attempt: MockAttempt, now: Date): Promise<MockAttempt> {
  return attempt.status === "in_progress" && isPastGrace(attempt, now) ? finishAttempt(attempt, now) : attempt;
}

export type SampleAttemptView =
  | { status: "in_progress"; formId: string; deadlineAt: string; serverNow: string; answers: Record<string, { value: string; seq: number }> }
  | { status: "submitted"; formId: string; score: AttemptScore; owned: boolean };

function toView(attempt: MockAttempt, now: Date): SampleAttemptView {
  if (attempt.status === "submitted" && attempt.score) {
    return { status: "submitted", formId: attempt.formId, score: attempt.score, owned: attempt.userId !== null };
  }
  return {
    status: "in_progress",
    formId: attempt.formId,
    deadlineAt: attempt.deadlineAt.toISOString(),
    serverNow: now.toISOString(),
    answers: Object.fromEntries(attempt.answers.map((answer) => [answer.itemId, { value: answer.value, seq: answer.seq }])),
  };
}

export async function getSampleAttemptView(cookies: Pick<CookieJar, "get">, user: Pick<SessionUser, "id"> | null, deps: Pick<ServerDeps, "clock">): Promise<SampleAttemptView | null> {
  const attempt = await findOwnAttempt(cookies, user);
  if (!attempt) return null;
  const now = deps.clock.now();
  return toView(await settleAttempt(attempt, now), now);
}

function setGuestCookie(ctx: GuardContext, token: string) {
  const secure = ctx.deps.env.appEnv === "staging" || ctx.deps.env.appEnv === "production";
  ctx.cookies.set(SAMPLE_COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: (GUEST_ATTEMPT_DAYS * DAY_MS) / 1000 });
}

async function createAttempt(formId: string, utm: MockAttempt["utm"], ctx: GuardContext): Promise<MockAttempt> {
  const now = ctx.deps.clock.now();
  const token = ctx.user ? null : randomBytes(32).toString("base64url");
  const [attempt] = await MockAttemptModel.create([
    {
      formId,
      formKey: SAMPLE_FORM_KEY,
      tokenHash: token ? hashSampleToken(token) : null,
      userId: ctx.user?.id ?? null,
      status: "in_progress",
      startedAt: now,
      deadlineAt: new Date(now.getTime() + SAMPLE_MINUTES * 60_000),
      deleteAfter: token ? new Date(now.getTime() + GUEST_ATTEMPT_DAYS * DAY_MS) : null,
      utm,
    },
  ]);
  if (!attempt) throw new Error("Attempt insert returned nothing");
  if (token) setGuestCookie(ctx, token);
  return attempt.toObject();
}

export const startSampleDefinition = {
  name: "mock.sample-start",
  access: { kind: "public" },
  input: startSampleSchema,
  rateLimit: { limit: SAMPLE_START_LIMIT_PER_HOUR, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const now = ctx.deps.clock.now();
    const existing = await findOwnAttempt(ctx.cookies, ctx.user);
    if (existing) {
      const settled = await settleAttempt(existing, now);
      return { deadlineAt: settled.deadlineAt.toISOString(), status: settled.status };
    }
    const form = await MockFormModel.findOne({ formKey: SAMPLE_FORM_KEY, status: "live" }, { _id: 1 }).lean();
    if (!form) throw new AppError("NOT_FOUND", "The sample test isn't available yet.");
    if (!(await verifyTurnstile(input.turnstileToken, { secret: ctx.deps.env.turnstileSecretKey, ip: ctx.meta.ip }))) {
      const message = "Complete the security check to continue.";
      throw new AppError("VALIDATION_FAILED", message, [{ field: "turnstileToken", code: "captcha_failed", message }]);
    }
    const utm = { source: input.utm?.source ?? null, medium: input.utm?.medium ?? null, campaign: input.utm?.campaign ?? null };
    try {
      const attempt = await createAttempt(form._id, utm, ctx);
      return { deadlineAt: attempt.deadlineAt.toISOString(), status: attempt.status };
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      // Lost a parallel start for this account (MOCK-08): use the winner.
      const winner = await findOwnAttempt(ctx.cookies, ctx.user);
      if (!winner) throw new Error("Attempt conflict without a winner");
      return { deadlineAt: winner.deadlineAt.toISOString(), status: winner.status };
    }
  },
} satisfies GuardDefinition<typeof startSampleSchema, { deadlineAt: string; status: MockAttempt["status"] }>;

/** Each answer is updated atomically and only by a newer sequence number (MOCK-04). */
async function storeAnswer(attemptId: string, answer: { itemId: string; value: string; seq: number }) {
  const newer = await MockAttemptModel.updateOne(
    { _id: attemptId, status: "in_progress", answers: op({ $elemMatch: { itemId: answer.itemId, seq: op({ $lt: answer.seq }) } }) },
    { $set: { "answers.$.value": answer.value, "answers.$.seq": answer.seq } },
  );
  if (newer.modifiedCount > 0) return;
  await MockAttemptModel.updateOne(
    { _id: attemptId, status: "in_progress", "answers.itemId": op({ $ne: answer.itemId }) },
    { $push: { answers: answer } },
  );
}

export const saveSampleAnswersDefinition = {
  name: "mock.sample-save",
  access: { kind: "public" },
  input: saveSampleAnswersSchema,
  rateLimit: { limit: 600, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const attempt = await findOwnAttempt(ctx.cookies, ctx.user);
    if (!attempt) throw new AppError("NOT_FOUND", NO_ATTEMPT);
    const now = ctx.deps.clock.now();
    if ((await settleAttempt(attempt, now)).status !== "in_progress") throw new AppError("SECTION_CLOSED", CLOSED);
    const form = await MockFormModel.findById(attempt.formId, { itemIds: 1 }).lean();
    const allowed = new Set(form?.itemIds ?? []);
    const stranger = input.answers.find((answer) => !allowed.has(answer.itemId));
    if (stranger) {
      throw new AppError("VALIDATION_FAILED", "Some answers are not valid.", [{ field: "answers", code: "unknown_item", message: "This question isn't in your test" }]);
    }
    for (const answer of input.answers) await storeAnswer(attempt._id, answer);
    return { saved: input.answers.length };
  },
} satisfies GuardDefinition<typeof saveSampleAnswersSchema, { saved: number }>;

export const submitSampleDefinition = {
  name: "mock.sample-submit",
  access: { kind: "public" },
  input: emptySchema,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (_input, ctx) => {
    const attempt = await findOwnAttempt(ctx.cookies, ctx.user);
    if (!attempt) throw new AppError("NOT_FOUND", NO_ATTEMPT);
    const finished = await finishAttempt(attempt, ctx.deps.clock.now());
    if (!finished.score) throw new Error("Submitted attempt has no score");
    return finished.score;
  },
} satisfies GuardDefinition<typeof emptySchema, AttemptScore>;
