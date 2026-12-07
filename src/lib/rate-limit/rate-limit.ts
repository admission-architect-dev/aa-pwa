import { createHash } from "node:crypto";

import { Schema } from "mongoose";

import { defineModel, op } from "@/lib/db/connect";
import type { Clock } from "@/lib/time/clock";

/**
 * Fixed-window rate limiter stored in MongoDB (risk A8), so limits hold across
 * serverless instances and restarts. Expired windows are removed by a TTL index.
 */
type RateLimitWindow = {
  _id: string;
  count: number;
  expiresAt: Date;
};

const rateLimitSchema = new Schema<RateLimitWindow>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: "rateLimits", versionKey: false, strict: true },
);
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const RateLimitModel = defineModel<RateLimitWindow>("RateLimitWindow", rateLimitSchema);

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

export type RateLimitRule = {
  /** Max requests per window. */
  limit: number;
  windowMs: number;
};

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

function hashSubject(subject: string | null): string {
  return createHash("sha256")
    .update(subject ?? "unknown")
    .digest("base64url")
    .slice(0, 22);
}

function windowKey(bucket: string, subject: string | null, rule: RateLimitRule, now: number) {
  const windowStart = Math.floor(now / rule.windowMs) * rule.windowMs;
  return { key: `${bucket}:${hashSubject(subject)}:${windowStart}`, expiresAt: new Date(windowStart + rule.windowMs) };
}

/**
 * Puts a timed hold on `bucket` + `subject` (e.g. an account lock) until `until`.
 * Reads compare against the app clock, not the TTL index, which can lag a minute.
 */
export async function setHold(bucket: string, subject: string | null, until: Date): Promise<void> {
  const key = `${bucket}:${hashSubject(subject)}:hold`;
  await RateLimitModel.updateOne({ _id: key }, { $set: { count: 1, expiresAt: until } }, { upsert: true });
}

/** Lifts a hold early (e.g. a password reset ends the login lock). */
export async function clearHold(bucket: string, subject: string | null): Promise<void> {
  await RateLimitModel.deleteOne({ _id: `${bucket}:${hashSubject(subject)}:hold` });
}

/** Starts the current window's count for `bucket` + `subject` again from zero. */
export async function clearRateLimit(bucket: string, subject: string | null, rule: RateLimitRule, clock: Clock): Promise<void> {
  const { key } = windowKey(bucket, subject, rule, clock.now().getTime());
  await RateLimitModel.deleteOne({ _id: key });
}

/** When the hold ends, or null if there is none right now. */
export async function getHold(bucket: string, subject: string | null, clock: Clock): Promise<Date | null> {
  const key = `${bucket}:${hashSubject(subject)}:hold`;
  const hold = await RateLimitModel.findById(key).lean();
  return hold && hold.expiresAt.getTime() > clock.now().getTime() ? hold.expiresAt : null;
}

/** Current count for `bucket` + `subject` in this window, without adding a hit. */
export async function peekRateLimit(bucket: string, subject: string | null, rule: RateLimitRule, clock: Clock): Promise<number> {
  const { key } = windowKey(bucket, subject, rule, clock.now().getTime());
  const window = await RateLimitModel.findById(key).lean();
  return window?.count ?? 0;
}

/** Gives back one hit for work that never happened. Never goes below zero. */
export async function refundRateLimit(bucket: string, subject: string | null, rule: RateLimitRule, clock: Clock): Promise<void> {
  const { key } = windowKey(bucket, subject, rule, clock.now().getTime());
  await RateLimitModel.updateOne({ _id: key, count: op({ $gt: 0 }) }, { $inc: { count: -1 } });
}

/**
 * Counts one hit for `bucket` + `subject` (usually the client IP) and says
 * whether it is within the limit. The subject is hashed so raw IPs aren't stored.
 */
export async function hitRateLimit(
  bucket: string,
  subject: string | null,
  rule: RateLimitRule,
  clock: Clock,
): Promise<RateLimitResult> {
  const now = clock.now().getTime();
  const { key, expiresAt } = windowKey(bucket, subject, rule, now);

  const increment = () =>
    RateLimitModel.findOneAndUpdate(
      { _id: key },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: "after", lean: true },
    );
  // Two first hits in the same instant can race on the upsert; the loser retries once.
  const window = await increment().catch((error: unknown) => {
    if (isDuplicateKeyError(error)) return increment();
    throw error;
  });
  const count = window?.count ?? 1;
  if (count <= rule.limit) return { allowed: true };
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((expiresAt.getTime() - now) / 1000)) };
}
