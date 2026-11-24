import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import type { ServerDeps } from "@/lib/server-deps";

import { settleDeadlines } from "./attempts";
import { ExamAttemptModel, type ExamAttemptRecord } from "./engine.model";
import { finaliseIfReady, processEssayQueue } from "./grading";

type JobDeps = Pick<ServerDeps, "env" | "clock" | "email" | "ai">;

/**
 * Mock engine job (every minute or two): closes sections whose time is up and
 * submits finished attempts (SRD 4.8 step 6), then grades queued essays (MOCK-07).
 */
export async function runMockEngineJob(deps: JobDeps): Promise<{ settled: number; graded: number; toReview: number }> {
  const now = deps.clock.now();
  const open = await ExamAttemptModel.find({ status: "in_progress" }).sort({ updatedAt: 1 }).limit(200).lean<ExamAttemptRecord[]>();
  let settled = 0;
  for (const attempt of open) {
    const after = await settleDeadlines(attempt, now, deps);
    if (after.currentSection !== attempt.currentSection || after.status !== attempt.status) settled += 1;
  }
  const { graded, toReview } = await processEssayQueue(deps, 20);
  // Attempts whose essays were all graded by a human since the last run.
  const grading = await ExamAttemptModel.find({ status: "grading" }, { _id: 1 }).limit(100).lean();
  for (const attempt of grading) await finaliseIfReady(attempt._id, deps);
  return { settled, graded, toReview };
}

const noInput = z.object({});

export const mockEngineJobDefinition = {
  name: "jobs.mock-engine",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => runMockEngineJob(ctx.deps),
} satisfies GuardDefinition<typeof noInput, { settled: number; graded: number; toReview: number }>;
