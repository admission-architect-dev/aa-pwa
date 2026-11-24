import "server-only";

import { isAPIError } from "better-auth/api";
import { parseSetCookieHeader } from "better-auth/cookies";
import { z } from "zod";

import {
  ageOn,
  MAX_SIGN_UP_AGE,
  MIN_SIGN_UP_AGE,
  resendVerificationSchema,
  signInSchema,
  signUpSchema,
} from "@/features/auth/schemas/auth.schema";
import { studentSignUpOpen } from "@/config/env";
import { CURRENT_TERMS_VERSION } from "@/config/legal";
import { SIGN_UP_CLOSED_MESSAGE } from "@/features/auth/sign-up-status";
import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { authHeaders, getAuth } from "@/lib/auth/auth";
import { revokeSessions } from "@/lib/auth/revoked-sessions";
import { homePathFor } from "@/lib/auth/session-policy";
import { isPasswordBreached } from "@/lib/auth/breached-password";
import { verifyTurnstile } from "@/lib/auth/turnstile";
import { ACCOUNT_STATUSES, SIGNED_IN_STATUSES, UserModel } from "@/lib/auth/user.model";
import { AppError } from "@/lib/errors/app-error";
import { MfaFactorModel } from "@/lib/auth/mfa.model";
import { MFA_REQUIRED_ROLES, ROLES } from "@/lib/permissions/roles";
import { getHold, hitRateLimit, peekRateLimit, setHold } from "@/lib/rate-limit/rate-limit";
import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";

import { applySetCookies, clearSessionCookies } from "./set-cookies";
import { consumeVerificationToken, issueVerificationLink, sendExistingAccountNotice, sendVerificationEmail } from "./email-verification";

/** AUTH-03: 5 failed attempts per account in 15 minutes → 15-minute lock. */
const ACCOUNT_FAILURE_RULE = { limit: 4, windowMs: 15 * MINUTE_MS };
const ACCOUNT_LOCK_MS = 15 * MINUTE_MS;
/** AUTH-03: 20 failed attempts per IP in 15 minutes → CAPTCHA required. */
const IP_FAILURE_RULE = { limit: 20, windowMs: 15 * MINUTE_MS };
/** AUTH-02: resend max 3 per hour (per account). */
const RESEND_RULE = { limit: 3, windowMs: HOUR_MS };

const WRONG_CREDENTIALS = "Email or password is incorrect.";
const LOCKED = "Too many failed attempts. Try again in 15 minutes, or reset your password.";

// ─── Sign-up (AUTH-01, SRD 3.3) ────────────────────────────────────────────

export const signUpDefinition = {
  name: "auth.sign-up",
  access: { kind: "public" },
  input: signUpSchema,
  // [TBC] Not set by the SRD: a safety limit per IP against mass sign-ups.
  rateLimit: { limit: 10, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    // Waitlist-only launch (decision 2026-11-24): refuse before any check that could reveal anything.
    if (!studentSignUpOpen(ctx.deps.env)) throw new AppError("FORBIDDEN", SIGN_UP_CLOSED_MESSAGE);
    const now = ctx.deps.clock.now();
    const age = ageOn(input.dateOfBirth, now);
    if (age < MIN_SIGN_UP_AGE || age > MAX_SIGN_UP_AGE) {
      const message = `You must be between ${MIN_SIGN_UP_AGE} and ${MAX_SIGN_UP_AGE} to create an account.`;
      throw new AppError("VALIDATION_FAILED", message, [{ field: "dateOfBirth", code: "age_out_of_range", message }]);
    }
    if (await isPasswordBreached(input.password)) {
      const message = "This password has appeared in a data breach. Choose a different one.";
      throw new AppError("VALIDATION_FAILED", message, [{ field: "password", code: "password_breached", message }]);
    }

    // Answers the same way whether or not the email already has an account (requireEmailVerification).
    const createAccount = () =>
      getAuth(ctx.deps).api.signUpEmail({
        body: {
          name: input.name,
          email: input.email,
          password: input.password,
          dateOfBirth: input.dateOfBirth,
          countryCode: input.countryCode,
          termsVersion: CURRENT_TERMS_VERSION,
          termsAcceptedAt: now,
        },
        headers: authHeaders(ctx.headers, ctx.meta),
      });
    let userId: string;
    try {
      userId = (await createAccount()).user.id;
    } catch (error) {
      if (!isAPIError(error)) throw error;
      // Lost a race with a simultaneous sign-up for the same email (unique index):
      // answer exactly like any other existing email.
      if (await UserModel.exists({ email: input.email })) return { status: "check_your_email" as const };
      // Otherwise MongoDB refused the write for a transient reason (e.g. "catalog
      // changes" while an index builds), which Better Auth doesn't retry: try once more.
      if (error.body?.code !== "FAILED_TO_CREATE_USER") throw error;
      try {
        userId = (await createAccount()).user.id;
      } catch (retryError) {
        if (isAPIError(retryError) && (await UserModel.exists({ email: input.email }))) return { status: "check_your_email" as const };
        throw retryError;
      }
    }

    // Emails, links and the audit entry happen after the response, so timing
    // doesn't reveal which branch ran.
    const { deps, meta } = ctx;
    ctx.defer(async () => {
      const created = await UserModel.findById(userId).lean();
      if (created) {
        const url = await issueVerificationLink(created._id, deps);
        await sendVerificationEmail(created, url, deps);
        await recordAudit({
          actor: { type: "user", id: created._id, role: created.role },
          action: "user.registered",
          targetType: "user",
          targetId: created._id,
          meta: { requestId: meta.requestId, ip: meta.ip, userAgent: meta.userAgent },
          after: { status: created.status, termsVersion: CURRENT_TERMS_VERSION },
        });
        return;
      }
      const existing = await UserModel.findOne({ email: input.email }).lean();
      if (existing) await sendExistingAccountNotice(existing, deps);
    });
    return { status: "check_your_email" as const };
  },
} satisfies GuardDefinition<typeof signUpSchema, { status: "check_your_email" }>;

// ─── Email verification (AUTH-02) ──────────────────────────────────────────

const verifyEmailSchema = z.object({ token: z.string().trim().min(20).max(200) });

export const verifyEmailDefinition = {
  name: "auth.verify-email",
  access: { kind: "public" },
  input: verifyEmailSchema,
  rateLimit: { limit: 20, windowMs: 15 * MINUTE_MS },
  handler: async (input, ctx) => consumeVerificationToken(input.token, ctx.meta, ctx.deps),
} satisfies GuardDefinition<typeof verifyEmailSchema, unknown>;

export const resendVerificationDefinition = {
  name: "auth.resend-verification",
  access: { kind: "public" },
  input: resendVerificationSchema,
  rateLimit: { limit: 10, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    // Per-account limit, counted even for unknown emails so the answer never differs.
    const allowed = await hitRateLimit("auth.resend-verification.account", input.email, RESEND_RULE, ctx.deps.clock);
    if (!allowed.allowed) throw new AppError("RATE_LIMITED", "Too many emails requested. Try again in an hour.");
    const { deps } = ctx;
    ctx.defer(async () => {
      const user = await UserModel.findOne({ email: input.email }).lean();
      if (!user || user.status !== "pending_verification") return;
      const url = await issueVerificationLink(user._id, deps);
      await sendVerificationEmail(user, url, deps);
    });
    return { status: "check_your_email" as const };
  },
} satisfies GuardDefinition<typeof resendVerificationSchema, { status: "check_your_email" }>;

// ─── Sign-in with lockout (AUTH-03) ────────────────────────────────────────

/** The fields Better Auth returns for the signed-in user (role and status are our additional fields). */
const signedInUserSchema = z.object({ id: z.string().min(1), role: z.enum(ROLES), status: z.enum(ACCOUNT_STATUSES) });

export const signInDefinition = {
  name: "auth.sign-in",
  access: { kind: "public" },
  input: signInSchema,
  handler: async (input, ctx) => {
    const { clock, env } = ctx.deps;
    const ip = ctx.meta.ip;

    const ipFailures = await peekRateLimit("auth.login-failed.ip", ip, IP_FAILURE_RULE, clock);
    if (ipFailures >= IP_FAILURE_RULE.limit) {
      const passed = await verifyTurnstile(input.turnstileToken, { secret: env.turnstileSecretKey, ip });
      if (!passed) {
        const message = "Complete the security check to continue.";
        throw new AppError("VALIDATION_FAILED", message, [{ field: "turnstileToken", code: "captcha_required", message }]);
      }
    }
    // Locks are keyed by the email typed, so unknown emails lock too and reveal nothing.
    if (await getHold("auth.login-lock", input.email, clock)) throw new AppError("RATE_LIMITED", LOCKED);

    const auth = getAuth(ctx.deps);
    let setCookie: string | null;
    let signedIn: z.infer<typeof signedInUserSchema>;
    try {
      const result = await auth.api.signInEmail({
        body: { email: input.email, password: input.password, rememberMe: true },
        headers: authHeaders(ctx.headers, ctx.meta),
        returnHeaders: true,
      });
      setCookie = result.headers.get("set-cookie");
      signedIn = signedInUserSchema.parse(result.response.user);
    } catch (error) {
      if (isAPIError(error) && error.body?.code === "INVALID_EMAIL_OR_PASSWORD") {
        await recordFailedSignIn(input.email, ctx);
        throw new AppError("UNAUTHENTICATED", WRONG_CREDENTIALS);
      }
      if (isAPIError(error) && error.body?.code === "EMAIL_NOT_VERIFIED") {
        // Only reachable with the right password, so this reveals nothing to a stranger.
        throw new AppError("FORBIDDEN", "Confirm your email address first. We can send you a new link.", [
          { field: "email", code: "email_not_verified", message: "Email not confirmed yet" },
        ]);
      }
      throw error;
    }

    const user = { _id: signedIn.id, role: signedIn.role, status: signedIn.status };
    const refuse = async (error: AppError) => {
      // Undo the session Better Auth just created before refusing.
      await auth.api.signOut({ headers: withCookies(ctx.headers, setCookie) }).catch(() => undefined);
      throw error;
    };
    if (!SIGNED_IN_STATUSES.has(user.status)) {
      return refuse(new AppError("FORBIDDEN", "This account can't sign in. Contact support if you think this is a mistake."));
    }
    // RBAC-04: Admin and Super Admin keep a session that counts as signed out until the
    // two-step code is checked (src/features/auth/server/mfa-flows.ts).
    if (MFA_REQUIRED_ROLES.has(user.role)) {
      applySetCookies(setCookie, ctx.cookies);
      const factor = await MfaFactorModel.findById(user._id).select({ enabledAt: 1 }).lean();
      await recordAudit({ actor: { type: "user", id: user._id, role: user.role }, action: "auth.login_password_ok", targetType: "user", targetId: user._id, meta: ctx.meta });
      return { status: "mfa_required" as const, step: factor?.enabledAt ? ("verify" as const) : ("enroll" as const) };
    }

    applySetCookies(setCookie, ctx.cookies);
    await recordAudit({ actor: { type: "user", id: user._id, role: user.role }, action: "auth.login", targetType: "user", targetId: user._id, meta: ctx.meta });
    return { status: "signed_in" as const, home: homePathFor(user.role) };
  },
} satisfies GuardDefinition<typeof signInSchema, SignInResult>;

export type SignInResult = { status: "signed_in"; home: string } | { status: "mfa_required"; step: "verify" | "enroll" };

/** AUTH-03 bookkeeping for a failed attempt (also used for wrong two-step codes, RBAC-04). */
export async function recordFailedSignIn(email: string, ctx: GuardContext, reason: "password" | "two_step_code" = "password"): Promise<void> {
  const { clock } = ctx.deps;
  const [, account, user] = await Promise.all([
    hitRateLimit("auth.login-failed.ip", ctx.meta.ip, IP_FAILURE_RULE, clock),
    hitRateLimit("auth.login-failed.account", email, ACCOUNT_FAILURE_RULE, clock),
    UserModel.findOne({ email }).lean(),
  ]);
  // A wrong two-step code means the password was right: record it against the person (RBAC-04).
  await recordAudit({
    actor: reason === "two_step_code" && user ? { type: "user", id: user._id, role: user.role } : { type: "guest" },
    action: reason === "two_step_code" ? "auth.mfa_failed" : "auth.login_failed",
    targetType: "user",
    targetId: user?._id ?? null,
    meta: ctx.meta,
  });
  if (account.allowed) return;
  await setHold("auth.login-lock", email, new Date(clock.now().getTime() + ACCOUNT_LOCK_MS));
  if (!user) return;
  const { deps } = ctx;
  ctx.defer(async () => {
    await deps.email.send({
      to: user.email,
      subject: "Your account was locked after failed sign-in attempts",
      text: (reason === "two_step_code"
        ? [
            `Hi ${user.name},`,
            "",
            "Your password was entered correctly, but the two-step code was wrong 5 times, so we locked your account for 15 minutes.",
            `If this wasn't you, someone knows your password: change your password as soon as the lock ends (${deps.env.appUrl}/forgot-password) and tell the Super Admin.`,
          ]
        : [
            `Hi ${user.name},`,
            "",
            "There were 5 failed attempts to sign in to your Admission Architect account, so we locked it for 15 minutes.",
            `If this wasn't you, reset your password at ${deps.env.appUrl}/forgot-password once the lock ends.`,
          ]
      ).join("\n"),
    });
    await recordAudit({ actor: { type: "system", job: "auth.lockout" }, action: "auth.account_locked", targetType: "user", targetId: user._id });
  });
}

// ─── Sign-out ──────────────────────────────────────────────────────────────

const signOutSchema = z.object({});

export const signOutDefinition = {
  name: "auth.sign-out",
  access: { kind: "public" },
  input: signOutSchema,
  handler: async (_input, ctx) => {
    // Recorded as revoked first, so a copy of this cookie used later is noticed (AUTH-05).
    if (ctx.user) await revokeSessions(ctx.user.id, "logout", ctx.deps.clock, { onlySessionId: ctx.user.sessionId });
    const result = await getAuth(ctx.deps)
      .api.signOut({ headers: ctx.headers, returnHeaders: true })
      .catch(() => null);
    applySetCookies(result?.headers.get("set-cookie") ?? null, ctx.cookies);
    // Whatever Better Auth answered, this browser must not keep the ended session's cookie.
    clearSessionCookies(ctx.cookies);
    if (ctx.user) await recordAudit({ actor: actorOf(ctx.user), action: "auth.logout", targetType: "user", targetId: ctx.user.id, meta: ctx.meta });
    return { signedOut: true as const };
  },
} satisfies GuardDefinition<typeof signOutSchema, { signedOut: true }>;

// ─── Cookies ───────────────────────────────────────────────────────────────

/** Request headers carrying the cookies from a Set-Cookie header (to act on a session just created). */
function withCookies(headers: Headers, setCookie: string | null): Headers {
  const next = new Headers(headers);
  if (!setCookie) return next;
  const pairs = [...parseSetCookieHeader(setCookie)].map(([name, attributes]) => `${name}=${attributes.value}`);
  next.set("cookie", pairs.join("; "));
  return next;
}
