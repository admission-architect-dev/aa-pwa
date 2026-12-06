import "server-only";

import { clearHold, clearRateLimit } from "@/lib/rate-limit/rate-limit";
import { type Clock, MINUTE_MS } from "@/lib/time/clock";

/** AUTH-03: 5 failed attempts per account in 15 minutes → 15-minute lock. */
export const ACCOUNT_FAILURE_RULE = { limit: 4, windowMs: 15 * MINUTE_MS };
export const ACCOUNT_LOCK_MS = 15 * MINUTE_MS;
export const ACCOUNT_FAILURE_BUCKET = "auth.login-failed.account";
export const LOGIN_LOCK_BUCKET = "auth.login-lock";

/**
 * QA #1 / AUTH-07: a password reset ends the lock and starts the account's
 * failed-attempt count again from zero, so one typo afterwards doesn't re-lock it.
 * The per-IP count is kept on purpose (it guards against guessing from one place).
 */
export async function endLoginLock(email: string, clock: Clock): Promise<void> {
  const subject = email.trim().toLowerCase();
  await Promise.all([clearHold(LOGIN_LOCK_BUCKET, subject), clearRateLimit(ACCOUNT_FAILURE_BUCKET, subject, ACCOUNT_FAILURE_RULE, clock)]);
}
