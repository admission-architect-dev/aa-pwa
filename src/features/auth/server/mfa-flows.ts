import "server-only";

import { createHash, randomBytes } from "node:crypto";

import mongoose from "mongoose";
import { z } from "zod";

import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { appSecretFor } from "@/lib/auth/auth";
import { LOGIN_LOCK_BUCKET } from "@/lib/auth/login-lock";
import { MfaFactorModel } from "@/lib/auth/mfa.model";
import { revokeSessions } from "@/lib/auth/revoked-sessions";
import { openSecret, sealSecret } from "@/lib/auth/secret-box";
import type { SessionUser } from "@/lib/auth/session";
import { nextPathFor } from "@/lib/auth/next-path";
import { base32Encode, newTotpSecret, otpauthUri, verifyTotp } from "@/lib/auth/totp";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { getHold, hitRateLimit } from "@/lib/rate-limit/rate-limit";
import { MINUTE_MS } from "@/lib/time/clock";

import { recordFailedSignIn } from "./auth-flows";
import { clearSessionCookies } from "./set-cookies";

/**
 * RBAC-04: 5 wrong codes per account in 15 minutes (the 5th is refused), counted
 * across all of that person's logins so opening more sessions buys no extra guesses.
 */
const WRONG_CODE_RULE = { limit: 4, windowMs: 15 * MINUTE_MS };
const RECOVERY_CODE_COUNT = 10;
const ISSUER = "Admission Architect";
const WRONG_CODE = "That code isn't right. Check your authenticator app and try again.";

const KEY_UNREADABLE = "Your authenticator app needs setting up again after a change on our side. Choose \"use a recovery code\" below to do that. No recovery codes? Ask a Super Admin to reset your two-step login.";

const codeSchema = z.string().trim().min(6).max(12);

/**
 * The saved authenticator key, or null when it can't be read: AUTH_SECRET isn't the
 * one it was sealed with (R40; this happened with the new Vercel account, 17 Dec 2026).
 */
function openKey(secretSealed: string, user: SessionUser, ctx: GuardContext): Buffer | null {
  const appSecret = appSecretFor(ctx.deps.env);
  try {
    return openSecret(secretSealed, appSecret);
  } catch {
    console.error(JSON.stringify({ level: "error", event: "auth.mfa_key_unreadable", userId: user.id }));
    return null;
  }
}

function pendingUser(ctx: GuardContext): SessionUser {
  if (!ctx.user) throw new AppError("UNAUTHENTICATED", "Sign in again to continue.");
  return ctx.user;
}

function hashRecoveryCode(code: string): string {
  // High-entropy random codes, so a fast hash is enough (no dictionary to try).
  return createHash("sha256").update(code.replace(/[\s-]/g, "").toUpperCase()).digest("hex");
}

function newRecoveryCode(): string {
  const raw = base32Encode(randomBytes(7)).slice(0, 10);
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

async function markVerified(user: SessionUser, now: Date): Promise<void> {
  await mongoose.connection.collection<{ _id: string }>("sessions").updateOne({ _id: user.sessionId }, { $set: { mfaVerifiedAt: now } });
}

async function emailOf(userId: string) {
  const record = await UserModel.findById(userId).select({ email: 1, name: 1 }).lean();
  if (!record) throw new AppError("NOT_FOUND", "Account not found.");
  return record;
}

async function endThisLogin(user: SessionUser, ctx: GuardContext): Promise<never> {
  await revokeSessions(user.id, "mfa_failed", ctx.deps.clock, { onlySessionId: user.sessionId });
  clearSessionCookies(ctx.cookies);
  throw new AppError("RATE_LIMITED", "Too many wrong codes. Sign in again in 15 minutes.");
}

/** Refuses any code while the account is locked (AUTH-03), even on a login opened before the lock. */
async function refuseIfLocked(user: SessionUser, ctx: GuardContext): Promise<void> {
  const account = await emailOf(user.id);
  if (await getHold(LOGIN_LOCK_BUCKET, account.email, ctx.deps.clock)) await endThisLogin(user, ctx);
}

/** A wrong code counts toward this account's code limit and the AUTH-03 lock. */
async function wrongCode(user: SessionUser, ctx: GuardContext, field: "code" | "recoveryCode"): Promise<never> {
  const account = await emailOf(user.id);
  await recordFailedSignIn(account.email, ctx, "two_step_code");
  const perAccount = await hitRateLimit("auth.mfa-failed.user", user.id, WRONG_CODE_RULE, ctx.deps.clock);
  if (!perAccount.allowed) return endThisLogin(user, ctx);
  throw new AppError("VALIDATION_FAILED", WRONG_CODE, [{ field, code: "invalid_code", message: WRONG_CODE }]);
}

// ─── Set up two-step login (first sign-in) ─────────────────────────────────

const noInput = z.object({});

export const startMfaEnrollmentDefinition = {
  name: "auth.mfa.start-enrollment",
  access: { kind: "mfa-pending" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = pendingUser(ctx);
    const existing = await MfaFactorModel.findById(user.id).select({ enabledAt: 1, secretSealed: 1 }).lean();
    if (existing?.enabledAt) throw new AppError("FORBIDDEN", "Two-step login is already on for this account.");
    const account = await emailOf(user.id);
    // Reloading the page must not change a key the person may already have typed into their app.
    // An unreadable one (R40) can't be shown again, so the set-up starts over with a new key.
    const saved = existing ? openKey(existing.secretSealed, user, ctx) : null;
    if (saved) {
      const secret = saved;
      return { setupKey: base32Encode(secret), otpauthUri: otpauthUri({ secret, account: account.email, issuer: ISSUER }) };
    }
    const now = ctx.deps.clock.now();
    const fresh = { secretSealed: sealSecret(newTotpSecret(), appSecretFor(ctx.deps.env)), lastUsedStep: null, recoveryCodes: [], updatedAt: now };
    // R148: two requests at once (two tabs, a double load) must not replace each other's key, or
    // one page shows a key that never works. Only the first write counts; both then read it back.
    if (existing) await MfaFactorModel.updateOne({ _id: user.id, enabledAt: null, secretSealed: existing.secretSealed }, { $set: fresh });
    else await MfaFactorModel.updateOne({ _id: user.id }, { $setOnInsert: { ...fresh, enabledAt: null, createdAt: now } }, { upsert: true });
    const stored = await MfaFactorModel.findById(user.id).select({ enabledAt: 1, secretSealed: 1 }).lean();
    const secret = stored && !stored.enabledAt ? openKey(stored.secretSealed, user, ctx) : null;
    if (!secret) throw new AppError("INVALID_STATE", "Two-step login couldn't be set up. Reload the page and try again.");
    return { setupKey: base32Encode(secret), otpauthUri: otpauthUri({ secret, account: account.email, issuer: ISSUER }) };
  },
} satisfies GuardDefinition<typeof noInput, { setupKey: string; otpauthUri: string }>;

const confirmSchema = z.object({ code: codeSchema, next: z.string().trim().max(300).optional() });

export const confirmMfaEnrollmentDefinition = {
  name: "auth.mfa.confirm-enrollment",
  access: { kind: "mfa-pending" },
  input: confirmSchema,
  handler: async (input, ctx) => {
    const user = pendingUser(ctx);
    await refuseIfLocked(user, ctx);
    const now = ctx.deps.clock.now();
    const factor = await MfaFactorModel.findById(user.id).lean();
    if (!factor || factor.enabledAt) throw new AppError("FORBIDDEN", "Start setting up two-step login first.");
    const key = openKey(factor.secretSealed, user, ctx);
    if (!key) throw new AppError("INVALID_STATE", "This set-up can't be finished. Reload the page to start again with a new key.");
    const step = verifyTotp(key, input.code, now, null);
    if (step === null) return wrongCode(user, ctx, "code");

    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
    const enabled = await MfaFactorModel.updateOne(
      // Only the seed this code was checked against can be turned on.
      { _id: user.id, enabledAt: null, secretSealed: factor.secretSealed },
      { $set: { enabledAt: now, lastUsedStep: step, recoveryCodes: recoveryCodes.map((code) => ({ hash: hashRecoveryCode(code), usedAt: null })), updatedAt: now } },
    );
    if (enabled.modifiedCount === 0) throw new AppError("FORBIDDEN", "Two-step login is already on for this account.");
    await markVerified(user, now);

    const account = await emailOf(user.id);
    const { deps } = ctx;
    ctx.defer(async () => {
      await deps.email.send({
        to: account.email,
        subject: "Two-step login is on for your Admission Architect account",
        text: [
          `Hi ${account.name},`,
          "",
          "Two-step login was just turned on for your account. From now on you'll need your authenticator app as well as your password.",
          "If this wasn't you, contact the Super Admin straight away: someone may know your password.",
        ].join("\n"),
      });
    });
    await recordAudit({ actor: actorOf(user), action: "auth.mfa_enabled", targetType: "user", targetId: user.id, meta: ctx.meta });
    return { recoveryCodes, home: nextPathFor(user.role, input.next) };
  },
} satisfies GuardDefinition<typeof confirmSchema, { recoveryCodes: string[]; home: string }>;

// ─── Second step of every Admin sign-in ────────────────────────────────────

const verifySchema = z
  .object({ code: codeSchema.optional(), recoveryCode: z.string().trim().min(10).max(20).optional(), next: z.string().trim().max(300).optional() })
  .refine((value) => (value.code === undefined) !== (value.recoveryCode === undefined), {
    message: "Enter either a code from your app or a recovery code.",
    path: ["code"],
  });

export const verifyMfaDefinition = {
  name: "auth.mfa.verify",
  access: { kind: "mfa-pending" },
  input: verifySchema,
  handler: async (input, ctx) => {
    const user = pendingUser(ctx);
    await refuseIfLocked(user, ctx);
    const now = ctx.deps.clock.now();
    const factor = await MfaFactorModel.findById(user.id).lean();
    if (!factor?.enabledAt) throw new AppError("FORBIDDEN", "Set up two-step login first.");

    if (input.code !== undefined) {
      const key = openKey(factor.secretSealed, user, ctx);
      // Not a wrong code, so it doesn't count toward the lock.
      if (!key) throw new AppError("BUSINESS_RULE_VIOLATION", KEY_UNREADABLE);
      const step = verifyTotp(key, input.code, now, factor.lastUsedStep);
      if (step === null) return wrongCode(user, ctx, "code");
      // Conditional on the step we read, so two requests can't both spend one code.
      const used = await MfaFactorModel.updateOne({ _id: user.id, lastUsedStep: factor.lastUsedStep }, { $set: { lastUsedStep: step, updatedAt: now } });
      if (used.modifiedCount === 0) return wrongCode(user, ctx, "code");
    } else {
      const hash = hashRecoveryCode(input.recoveryCode ?? "");
      // Our own operator, so it's marked trusted: sanitizeFilter (src/lib/db/connect.ts) neuters untrusted ones.
      const used = await MfaFactorModel.updateOne(
        { _id: user.id, recoveryCodes: op({ $elemMatch: { hash, usedAt: null } }) },
        { $set: { "recoveryCodes.$.usedAt": now, updatedAt: now } },
      );
      if (used.modifiedCount === 0) return wrongCode(user, ctx, "recoveryCode");
      const left = factor.recoveryCodes.filter((code) => code.usedAt === null).length - 1;
      const account = await emailOf(user.id);
      const { deps } = ctx;
      ctx.defer(async () => {
        await deps.email.send({
          to: account.email,
          subject: "A recovery code was used on your Admission Architect account",
          text: [
            `Hi ${account.name},`,
            "",
            `Someone signed in with one of your recovery codes. You have ${left} left.`,
            "If this wasn't you, contact the Super Admin straight away.",
          ].join("\n"),
        });
      });
      // R40: the recovery code proved the second step, but the app's key can't be read any more.
      // Remove it and go to the set-up; this login stays pending until the new app code is confirmed.
      if (!openKey(factor.secretSealed, user, ctx)) {
        await MfaFactorModel.deleteOne({ _id: user.id, secretSealed: factor.secretSealed });
        await recordAudit({ actor: actorOf(user), action: "auth.mfa_setup_restarted", targetType: "user", targetId: user.id, meta: ctx.meta });
        return { home: "/two-step" };
      }
    }

    await markVerified(user, now);
    await recordAudit({
      actor: actorOf(user),
      action: "auth.mfa_verified",
      targetType: "user",
      targetId: user.id,
      meta: ctx.meta,
      after: { method: input.code !== undefined ? "totp" : "recovery_code" },
    });
    return { home: nextPathFor(user.role, input.next) };
  },
} satisfies GuardDefinition<typeof verifySchema, { home: string }>;
