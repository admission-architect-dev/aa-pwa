import "server-only";

import type { GuardDefinition } from "@/lib/access/guard";
import { AppError } from "@/lib/errors/app-error";
import { HOUR_MS } from "@/lib/time/clock";

import { type MockItemType, SAMPLE_ACTION_IP_CEILING_PER_HOUR, SAMPLE_COOKIE, SAMPLE_FORM_KEY } from "../constants/mock.constants";
import { emptySchema } from "../schemas/mock.schema";
import { type AttemptScore, isCorrect } from "../utils/score";
import { type MockAttempt, MockAttemptModel, MockFormModel } from "./mock.model";
import { getSampleAttemptView, hashSampleToken, recordAttemptLead, settleAttempt } from "./sample-attempts";
import { formItems } from "./sample-reads";

export type SampleReviewQuestion = {
  id: string;
  number: number;
  type: MockItemType;
  stem: string;
  yourAnswer: string;
  correct: boolean;
  correctAnswer: string;
  explanation: string;
};
export type SampleReview = { score: AttemptScore; questions: SampleReviewQuestion[] };

const NO_RESULT = "We couldn't find a finished test on this device.";

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

/** Answers and explanations, only for an account's own submitted attempt (MOCK-02). */
export async function buildSampleReview(attempt: MockAttempt): Promise<SampleReview> {
  if (attempt.status !== "submitted" || !attempt.score || !attempt.userId) throw new AppError("INVALID_STATE", "Finish the test first.");
  const form = await MockFormModel.findById(attempt.formId).lean();
  if (!form) throw new Error("Attempt references a missing form");
  const items = await formItems(form);
  const answers = new Map(attempt.answers.map((answer) => [answer.itemId, answer.value]));
  return {
    score: attempt.score,
    questions: items.map((item, index) => {
      const yourAnswer = answers.get(item._id) ?? "";
      return {
        id: item._id,
        number: index + 1,
        type: item.type,
        stem: item.stem,
        yourAnswer,
        correct: isCorrect({ id: item._id, type: item.type, accepted: item.accepted }, yourAnswer),
        correctAnswer: item.accepted[0] ?? "",
        explanation: item.explanation,
      };
    }),
  };
}

export async function getOwnSampleReview(userId: string): Promise<SampleReview | null> {
  const attempt = await MockAttemptModel.findOne({ userId, formKey: SAMPLE_FORM_KEY, status: "submitted" }).lean();
  return attempt ? buildSampleReview(attempt) : null;
}

async function reviewIfFinished(attempt: MockAttempt): Promise<SampleReview | null> {
  return attempt.status === "submitted" ? buildSampleReview(attempt) : null;
}

/**
 * MOCK-13: the user has said the guest test in this browser is theirs. Returns
 * the review, or null when the test is still running and they can carry on.
 */
export const claimSampleDefinition = {
  name: "mock.sample-claim",
  access: { kind: "authenticated" },
  input: emptySchema,
  rateLimit: { limit: SAMPLE_ACTION_IP_CEILING_PER_HOUR, windowMs: HOUR_MS },
  handler: async (_input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const token = ctx.cookies.get(SAMPLE_COOKIE);
    const tokenHash = token ? hashSampleToken(token) : null;
    const now = ctx.deps.clock.now();

    const alreadyOwned = await MockAttemptModel.findOne({ userId: user.id, formKey: SAMPLE_FORM_KEY }).lean();
    if (alreadyOwned) {
      const settled = await settleAttempt(alreadyOwned, now);
      // One sample per account: a later guest copy from this browser is discarded.
      if (tokenHash && settled.status === "submitted") {
        await MockAttemptModel.deleteOne({ tokenHash, userId: null });
        ctx.cookies.delete(SAMPLE_COOKIE);
      }
      return reviewIfFinished(settled);
    }
    if (!tokenHash) throw new AppError("NOT_FOUND", NO_RESULT);

    // Auto-submits a test whose time ran out, so its result can be claimed.
    // No guest attempt can also mean a parallel claim just moved it to this account.
    const view = await getSampleAttemptView({ get: () => token }, null, ctx.deps);
    if (view) {
      try {
        const claimed = await MockAttemptModel.findOneAndUpdate(
          { tokenHash, userId: null },
          { $set: { userId: user.id, tokenHash: null, claimedAt: now, deleteAfter: null } },
          { returnDocument: "after", lean: true },
        );
        if (claimed) {
          ctx.cookies.delete(SAMPLE_COOKIE);
          // A running test records its lead when it finishes.
          if (claimed.status === "submitted") await recordAttemptLead(claimed, now);
          return await reviewIfFinished(claimed);
        }
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
      }
    }
    // Lost a parallel claim: the winner's result is this account's result.
    const winner = await MockAttemptModel.findOne({ userId: user.id, formKey: SAMPLE_FORM_KEY }).lean();
    if (!winner) throw new AppError("NOT_FOUND", NO_RESULT);
    ctx.cookies.delete(SAMPLE_COOKIE);
    return reviewIfFinished(winner);
  },
} satisfies GuardDefinition<typeof emptySchema, SampleReview | null>;

/** "Not mine": forgets the guest test on this browser. Nothing joins this account. */
export const dismissSampleDefinition = {
  name: "mock.sample-dismiss",
  access: { kind: "authenticated" },
  input: emptySchema,
  rateLimit: { limit: SAMPLE_ACTION_IP_CEILING_PER_HOUR, windowMs: HOUR_MS },
  handler: async (_input, ctx) => {
    ctx.cookies.delete(SAMPLE_COOKIE);
    return { dismissed: true };
  },
} satisfies GuardDefinition<typeof emptySchema, { dismissed: boolean }>;
