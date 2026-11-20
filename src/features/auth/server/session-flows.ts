import "server-only";

import { isAPIError } from "better-auth/api";
import { parseCookies } from "better-auth/cookies";
import mongoose from "mongoose";
import { z } from "zod";

import { newPasswordSchema } from "@/features/auth/schemas/auth.schema";
import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { authHeaders, getAuth } from "@/lib/auth/auth";
import { isPasswordBreached } from "@/lib/auth/breached-password";
import { revokeSessions } from "@/lib/auth/revoked-sessions";
import { sessionEndReason, STAFF_ROLES } from "@/lib/auth/session-policy";
import type { SessionUser } from "@/lib/auth/session";
import { verifyTurnstile } from "@/lib/auth/turnstile";
import { UserModel } from "@/lib/auth/user.model";
import { MFA_REQUIRED_ROLES } from "@/lib/permissions/roles";
import { AppError } from "@/lib/errors/app-error";
import { describeUserAgent } from "@/lib/http/user-agent";
import { emailSchema } from "@/lib/validation/common";
import { hitRateLimit } from "@/lib/rate-limit/rate-limit";
import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";

import { applySetCookies, clearSessionCookies, SESSION_COOKIE_NAMES } from "./set-cookies";


type SessionRow = {
  _id: string;
  token: string;
  userId: string;
  userAgent?: string | null;
  country?: string | null;
  signedInAt?: Date | null;
  lastSeenAt?: Date | null;
  mfaVerifiedAt?: Date | null;
  createdAt: Date;
  expiresAt: Date;
};

function sessionRows() {
  return mongoose.connection.collection<SessionRow>("sessions");
}

/** [TBC] Not set by the SRD: device sign-out actions per user per hour (risk R13). */
const DEVICE_ACTION_RULE = { limit: 30, windowMs: HOUR_MS };

/** Per user, not per IP: with an unknown IP every user would share one bucket. */
async function limitDeviceActions(user: SessionUser, ctx: GuardContext): Promise<void> {
  const result = await hitRateLimit("auth.device-actions.user", user.id, DEVICE_ACTION_RULE, ctx.deps.clock);
  if (!result.allowed) throw new AppError("RATE_LIMITED", "Too many sign-out requests. Try again later.");
}

function signedInUser(ctx: GuardContext): SessionUser {
  // "authenticated" access guarantees a user; this keeps the types honest.
  if (!ctx.user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return ctx.user;
}


const BREACHED = "This password has appeared in a data breach. Choose a different one.";

// ─── Device list (AUTH-05) ─────────────────────────────────────────────────

const noInput = z.object({});

export type DeviceView = {
  id: string;
  label: string;
  country: string | null;
  lastActiveAt: string;
  current: boolean;
};

export const listDevicesDefinition = {
  name: "auth.list-devices",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = signedInUser(ctx);
    const now = ctx.deps.clock.now();
    const all = await sessionRows()
      .find({ userId: user.id, expiresAt: { $gt: now } })
      .sort({ lastSeenAt: -1 })
      .toArray();
    // Better Auth keeps staff rows for 30 days; our rules end them sooner (8 hours,
    // admin idle). Show only sessions that would still be accepted, and end the rest.
    const rows = [];
    for (const row of all) {
      const reason = sessionEndReason({
        role: user.role,
        signedInAt: row.signedInAt ?? null,
        lastSeenAt: row.lastSeenAt ?? null,
        sessionCountry: null,
        requestCountry: null,
        now,
        mfaVerifiedAt: row.mfaVerifiedAt ?? null,
      });
      if (reason) await revokeSessions(user.id, reason, ctx.deps.clock, { onlySessionId: row._id });
      else rows.push(row);
    }
    // Only display fields leave the server: never the session token.
    return rows.map(
      (row): DeviceView => ({
        id: row._id,
        label: describeUserAgent(row.userAgent),
        country: row.country ?? null,
        lastActiveAt: (row.lastSeenAt ?? row.createdAt).toISOString(),
        current: row._id === user.sessionId,
      }),
    );
  },
} satisfies GuardDefinition<typeof noInput, DeviceView[]>;

// ─── Sign out one device / all devices (AUTH-05, AUTH-06) ──────────────────

const signOutDeviceSchema = z.object({ sessionId: z.string().trim().min(1).max(100) });

export const signOutDeviceDefinition = {
  name: "auth.sign-out-device",
  access: { kind: "authenticated" },
  input: signOutDeviceSchema,
  handler: async (input, ctx) => {
    const user = signedInUser(ctx);
    await limitDeviceActions(user, ctx);
    // Scoped to the caller: someone else's session id finds nothing → 404 (RBAC-02).
    const ended = await revokeSessions(user.id, "device_sign_out", ctx.deps.clock, { onlySessionId: input.sessionId });
    if (ended === 0) throw new AppError("NOT_FOUND", "That device isn't signed in.");
    if (input.sessionId === user.sessionId) clearSessionCookies(ctx.cookies);
    await recordAudit({ actor: actorOf(user), action: "auth.device_signed_out", targetType: "session", targetId: input.sessionId, meta: ctx.meta });
    return { signedOut: true as const, wasThisDevice: input.sessionId === user.sessionId };
  },
} satisfies GuardDefinition<typeof signOutDeviceSchema, { signedOut: true; wasThisDevice: boolean }>;

export const signOutEverywhereDefinition = {
  name: "auth.sign-out-everywhere",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = signedInUser(ctx);
    await limitDeviceActions(user, ctx);
    const ended = await revokeSessions(user.id, "all_devices", ctx.deps.clock);
    clearSessionCookies(ctx.cookies);
    await recordAudit({ actor: actorOf(user), action: "auth.signed_out_everywhere", targetType: "user", targetId: user.id, meta: ctx.meta, after: { sessionsEnded: ended } });
    return { signedOut: true as const, sessionsEnded: ended };
  },
} satisfies GuardDefinition<typeof noInput, { signedOut: true; sessionsEnded: number }>;

// ─── Change password (rotates the session: SRD 4.1 step 4) ─────────────────

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password").max(128),
  newPassword: newPasswordSchema,
});

/** [TBC] Not set by the SRD: guesses at the current password are limited per user. */
const CHANGE_PASSWORD_RULE = { limit: 5, windowMs: 15 * MINUTE_MS };

export const changePasswordDefinition = {
  name: "auth.change-password",
  access: { kind: "authenticated" },
  input: changePasswordSchema,
  handler: async (input, ctx) => {
    const user = signedInUser(ctx);
    const limited = await hitRateLimit("auth.change-password.user", user.id, CHANGE_PASSWORD_RULE, ctx.deps.clock);
    if (!limited.allowed) throw new AppError("RATE_LIMITED", "Too many attempts. Try again in 15 minutes.");
    if (await isPasswordBreached(input.newPassword)) {
      throw new AppError("VALIDATION_FAILED", BREACHED, [{ field: "newPassword", code: "password_breached", message: BREACHED }]);
    }
    const auth = getAuth(ctx.deps);
    try {
      await auth.api.changePassword({
        body: { currentPassword: input.currentPassword, newPassword: input.newPassword, revokeOtherSessions: false },
        headers: authHeaders(ctx.headers, ctx.meta),
      });
    } catch (error) {
      if (isAPIError(error) && error.body?.code === "INVALID_PASSWORD") {
        const message = "Your current password is incorrect.";
        throw new AppError("VALIDATION_FAILED", message, [{ field: "currentPassword", code: "invalid_password", message }]);
      }
      throw error;
    }
    // Staff keep their original sign-in time, so changing the password can't
    // stretch the 8-hour limit (code review 2026-11-20).
    const current = await sessionRows().findOne({ _id: user.sessionId });
    const keepSignedInAt = STAFF_ROLES.has(user.role) ? (current?.signedInAt ?? null) : null;
    // End every session, this one included, then sign this device in afresh (rotation).
    await revokeSessions(user.id, "password_change", ctx.deps.clock);
    const account = await UserModel.findById(user.id).lean();
    if (!account) throw new AppError("NOT_FOUND", "Account not found.");
    const fresh = await auth.api.signInEmail({
      body: { email: account.email, password: input.newPassword, rememberMe: true },
      headers: authHeaders(new Headers({ "user-agent": ctx.meta.userAgent ?? "" }), ctx.meta),
      returnHeaders: true,
    });
    if (keepSignedInAt) await sessionRows().updateMany({ userId: user.id }, { $set: { signedInAt: keepSignedInAt } });
    // RBAC-04: this person already passed the two-step code in this session; the fresh one keeps that.
    if (MFA_REQUIRED_ROLES.has(user.role) && current?.mfaVerifiedAt) {
      await sessionRows().updateMany({ userId: user.id }, { $set: { mfaVerifiedAt: current.mfaVerifiedAt } });
    }
    applySetCookies(fresh.headers.get("set-cookie"), ctx.cookies);
    await recordAudit({ actor: actorOf(user), action: "auth.password_changed", targetType: "user", targetId: user.id, meta: ctx.meta });
    return { changed: true as const };
  },
} satisfies GuardDefinition<typeof changePasswordSchema, { changed: true }>;

// ─── Forgot / reset password (AUTH-07) ─────────────────────────────────────

const requestResetSchema = z.object({
  email: emailSchema,
  turnstileToken: z.string().trim().min(1, "Complete the security check").max(2048),
});

/** [TBC] Not set by the SRD: per-email limit, counted for unknown emails too so answers never differ. */
const RESET_EMAIL_RULE = { limit: 3, windowMs: HOUR_MS };

export const requestPasswordResetDefinition = {
  name: "auth.request-password-reset",
  access: { kind: "public" },
  input: requestResetSchema,
  rateLimit: { limit: 5, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    // SRD 7.x: CAPTCHA on password reset, every time.
    const human = await verifyTurnstile(input.turnstileToken, { secret: ctx.deps.env.turnstileSecretKey, ip: ctx.meta.ip });
    if (!human) {
      const message = "Complete the security check to continue.";
      throw new AppError("VALIDATION_FAILED", message, [{ field: "turnstileToken", code: "captcha_required", message }]);
    }
    const perEmail = await hitRateLimit("auth.reset-password.email", input.email, RESET_EMAIL_RULE, ctx.deps.clock);
    if (!perEmail.allowed) throw new AppError("RATE_LIMITED", "Too many reset emails requested. Try again in an hour.");
    // The lookup and the email happen after the response, so the answer and its
    // timing are the same whether or not the email has an account (AUTH-07 ±100 ms).
    const { deps, headers, meta } = ctx;
    ctx.defer(async () => {
      await getAuth(deps).api.requestPasswordReset({
        body: { email: input.email, redirectTo: "/reset-password" },
        headers: authHeaders(headers, meta),
      });
    });
    return { status: "check_your_email" as const };
  },
} satisfies GuardDefinition<typeof requestResetSchema, { status: "check_your_email" }>;

const resetPasswordSchema = z.object({
  token: z.string().trim().min(10).max(200),
  newPassword: newPasswordSchema,
});

export const resetPasswordDefinition = {
  name: "auth.reset-password",
  access: { kind: "public" },
  input: resetPasswordSchema,
  rateLimit: { limit: 20, windowMs: 15 * MINUTE_MS },
  handler: async (input, ctx) => {
    if (await isPasswordBreached(input.newPassword)) {
      throw new AppError("VALIDATION_FAILED", BREACHED, [{ field: "newPassword", code: "password_breached", message: BREACHED }]);
    }
    try {
      // Single use: Better Auth consumes the (hashed) token; onPasswordReset ends every session.
      await getAuth(ctx.deps).api.resetPassword({ body: { newPassword: input.newPassword, token: input.token } });
    } catch (error) {
      if (isAPIError(error) && (error.body?.code === "INVALID_TOKEN" || error.body?.code === "USER_NOT_FOUND")) {
        const message = "This link is invalid, has expired or was already used. Request a new one.";
        throw new AppError("VALIDATION_FAILED", message, [{ field: "token", code: "invalid_token", message }]);
      }
      throw error;
    }
    return { reset: true as const };
  },
} satisfies GuardDefinition<typeof resetPasswordSchema, { reset: true }>;

// ─── Keep the cookie in step with a sliding session (R16) ──────────────────

export const refreshSessionDefinition = {
  name: "auth.refresh-session",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = signedInUser(ctx);
    const cookies = parseCookies(ctx.headers.get("cookie") ?? "");
    const name = SESSION_COOKIE_NAMES.find((candidate) => cookies.has(candidate));
    const value = name ? cookies.get(name) : undefined;
    const row = await sessionRows().findOne({ _id: user.sessionId });
    if (!name || !value || !row) return { refreshed: false as const };
    // The token doesn't change when Better Auth slides a session, only its expiry:
    // re-send the same signed value with the remaining lifetime.
    const maxAge = Math.floor((row.expiresAt.getTime() - ctx.deps.clock.now().getTime()) / 1000);
    if (maxAge <= 0) return { refreshed: false as const };
    ctx.cookies.set(name, value, { httpOnly: true, secure: name.startsWith("__Secure-"), sameSite: "lax", path: "/", maxAge });
    return { refreshed: true as const };
  },
} satisfies GuardDefinition<typeof noInput, { refreshed: boolean }>;
