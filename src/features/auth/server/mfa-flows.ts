import "server-only";

import { createHash, randomBytes } from "node:crypto";

import mongoose from "mongoose";
import { z } from "zod";

import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { appSecretFor } from "@/lib/auth/auth";
import { MfaFactorModel } from "@/lib/auth/mfa.model";
import { revokeSessions } from "@/lib/auth/revoked-sessions";
import { openSecret, sealSecret } from "@/lib/auth/secret-box";
import type { SessionUser } from "@/lib/auth/session";
import { homePathFor } from "@/lib/auth/session-policy";
import { base32Encode, newTotpSecret, otpauthUri, verifyTotp } from "@/lib/auth/totp";
import { UserModel } from "@/lib/auth/user.model";
import { AppError } from "@/lib/errors/app-error";
import { hitRateLimit } from "@/lib/rate-limit/rate-limit";
import { MINUTE_MS } from "@/lib/time/clock";

import { recordFailedSignIn } from "./auth-flows";
import { clearSessionCookies } from "./set-cookies";

/** RBAC-04: 5 wrong codes on one pending session end it (the 5th answer is refused). */
const WRONG_CODE_RULE = { limit: 4, windowMs: 15 * MINUTE_MS };
const RECOVERY_CODE_COUNT = 10;
const ISSUER = "Admission Architect";
const WRONG_CODE = "That code isn't right. Check your authenticator app and try again.";

const codeSchema = z.string().trim().min(6).max(12);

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

/** A wrong code counts toward this pending session's limit and the account lock (AUTH-03). */
async function wrongCode(user: SessionUser, ctx: GuardContext, field: "code" | "recoveryCode"): Promise<never> {
  const account = await emailOf(user.id);
  await recordFailedSignIn(account.email, ctx);
  const perSession = await hitRateLimit("auth.mfa-failed.session", user.sessionId, WRONG_CODE_RULE, ctx.deps.clock);
  if (!perSession.allowed) {
    await revokeSessions(user.id, "mfa_failed", ctx.deps.clock, { onlySessionId: user.sessionId });
    clearSessionCookies(ctx.cookies);
    throw new AppError("RATE_LIMITED", "Too many wrong codes. Sign in again in 15 minutes.");
  }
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
    const existing = await MfaFactorModel.findById(user.id).select({ enabledAt: 1 }).lean();
    if (existing?.enabledAt) throw new AppError("FORBIDDEN", "Two-step login is already on for this account.");
    const now = ctx.deps.clock.now();
    const secret = newTotpSecret();
    await MfaFactorModel.updateOne(
      { _id: user.id, enabledAt: null },
      {
        $set: { secretSealed: sealSecret(secret, appSecretFor(ctx.deps.env)), lastUsedStep: null, recoveryCodes: [], updatedAt: now },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
    const account = await emailOf(user.id);
    return { setupKey: base32Encode(secret), otpauthUri: otpauthUri({ secret, account: account.email, issuer: ISSUER }) };
  },
} satisfies GuardDefinition<typeof noInput, { setupKey: string; otpauthUri: string }>;

const confirmSchema = z.object({ code: codeSchema });

export const confirmMfaEnrollmentDefinition = {
  name: "auth.mfa.confirm-enrollment",
  access: { kind: "mfa-pending" },
  input: confirmSchema,
  handler: async (input, ctx) => {
    const user = pendingUser(ctx);
    const now = ctx.deps.clock.now();
    const factor = await MfaFactorModel.findById(user.id).lean();
    if (!factor || factor.enabledAt) throw new AppError("FORBIDDEN", "Start setting up two-step login first.");
    const step = verifyTotp(openSecret(factor.secretSealed, appSecretFor(ctx.deps.env)), input.code, now, null);
    if (step === null) return wrongCode(user, ctx, "code");

    const recoveryCodes = Array.from({ length: RECOVERY_CODE_COUNT }, newRecoveryCode);
    const enabled = await MfaFactorModel.updateOne(
      { _id: user.id, enabledAt: null },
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
    return { recoveryCodes, home: homePathFor(user.role) };
  },
} satisfies GuardDefinition<typeof confirmSchema, { recoveryCodes: string[]; home: string }>;

// ─── Second step of every Admin sign-in ────────────────────────────────────

const verifySchema = z
  .object({ code: codeSchema.optional(), recoveryCode: z.string().trim().min(10).max(20).optional() })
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
    const now = ctx.deps.clock.now();
    const factor = await MfaFactorModel.findById(user.id).lean();
    if (!factor?.enabledAt) throw new AppError("FORBIDDEN", "Set up two-step login first.");

    if (input.code !== undefined) {
      const step = verifyTotp(openSecret(factor.secretSealed, appSecretFor(ctx.deps.env)), input.code, now, factor.lastUsedStep);
      if (step === null) return wrongCode(user, ctx, "code");
      // Conditional on the step we read, so two requests can't both spend one code.
      const used = await MfaFactorModel.updateOne({ _id: user.id, lastUsedStep: factor.lastUsedStep }, { $set: { lastUsedStep: step, updatedAt: now } });
      if (used.modifiedCount === 0) return wrongCode(user, ctx, "code");
    } else {
      const hash = hashRecoveryCode(input.recoveryCode ?? "");
      // Driver call, not Mongoose: Mongoose's casting of $elemMatch on this array dropped the match.
      const used = await mongoose.connection.collection<{ _id: string }>("mfaFactors").updateOne(
        { _id: user.id, recoveryCodes: { $elemMatch: { hash, usedAt: null } } },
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
    return { home: homePathFor(user.role) };
  },
} satisfies GuardDefinition<typeof verifySchema, { home: string }>;
