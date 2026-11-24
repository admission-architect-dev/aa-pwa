import "server-only";

import { randomUUID } from "node:crypto";

import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { MINUTE_MS } from "@/lib/time/clock";

import { JobLockModel } from "./spend.model";

/** GUARD-10: a job that runs longer than this is abandoned (and logged). */
export const JOB_TIMEOUT_MS = 4 * MINUTE_MS;
/** The lock outlives the timeout a little, so a stuck run can't hold it forever. */
const LOCK_MS = JOB_TIMEOUT_MS + MINUTE_MS;

/**
 * Runs `work` only if no other copy of the job is running (a distributed lock
 * in MongoDB, so it holds across servers). A second call while the first runs
 * answers 409 at once. `now` is the app clock, for the lock's expiry.
 */
export async function withJobLock<T>(name: string, now: Date, work: () => Promise<T>, timeoutMs = JOB_TIMEOUT_MS): Promise<T> {
  const holder = randomUUID();
  try {
    await JobLockModel.findOneAndUpdate({ _id: name, expiresAt: op({ $lte: now }) }, { $set: { holder, expiresAt: new Date(now.getTime() + LOCK_MS) } }, { upsert: true });
  } catch (error) {
    // The upsert collided with a live lock (duplicate _id): another run holds it.
    if (error instanceof Error && "code" in error && error.code === 11000) throw new AppError("INVALID_STATE", "This job is already running.");
    throw error;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        console.error(JSON.stringify({ level: "error", event: "job.timeout", job: name, timeoutMs }));
        reject(new Error(`Job ${name} timed out`));
      }, timeoutMs);
    });
    return await Promise.race([work(), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
    await JobLockModel.deleteOne({ _id: name, holder });
  }
}
