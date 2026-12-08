import "server-only";

import mongoose from "mongoose";
import { z } from "zod";

import { ageOn, finishAccountSchema, googleCallbackQuerySchema, MAX_SIGN_UP_AGE, MIN_SIGN_UP_AGE } from "@/features/auth/schemas/auth.schema";
import { CURRENT_TERMS_VERSION } from "@/config/legal";
import { convertLeadForVerifiedUser } from "@/features/leads/server/lead-conversion";
import type { GuardDefinition } from "@/lib/access/guard";
import { authHeaders, getAuth } from "@/lib/auth/auth";
import { GOOGLE_REDIRECT_PATH, googleProviderOptions } from "@/lib/auth/google";
import { verifyPassword } from "@/lib/auth/password";
import { homePathFor } from "@/lib/auth/session-policy";
import { statusAfterEmailConfirmed, UserModel } from "@/lib/auth/user.model";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { AppError } from "@/lib/errors/app-error";
import { hitRateLimit } from "@/lib/rate-limit/rate-limit";
import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";
import { isSafeNextPath } from "@/lib/auth/next-path";

import { applySetCookies } from "./set-cookies";

const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/";

// ─── Start Sign in with Google (AUTH-04) ───────────────────────────────────

const startGoogleSchema = z.object({ next: z.string().trim().max(300).optional() });

export const startGoogleSignInDefinition = {
  name: "auth.google.start",
  access: { kind: "public" },
  input: startGoogleSchema,
  // [TBC] Not set by the SRD.
  rateLimit: { limit: 20, windowMs: 15 * MINUTE_MS },
  handler: async (input, ctx) => {
    if (!googleProviderOptions(ctx.deps.env)) throw new AppError("NOT_FOUND", "Google sign-in isn't available.");
    const result = await getAuth(ctx.deps).api.signInSocial({
      body: {
        provider: "google",
        // QA #35: /continue checks `next` again for the person's role before using it.
        callbackURL: isSafeNextPath(input.next) ? `/continue?next=${encodeURIComponent(input.next)}` : "/continue",
        newUserCallbackURL: "/finish-account",
        errorCallbackURL: "/login",
        disableRedirect: true,
      },
      headers: authHeaders(ctx.headers, ctx.meta),
      returnHeaders: true,
    });
    const url = result.response.url;
    if (typeof url !== "string" || !url.startsWith(GOOGLE_AUTHORIZE_URL)) throw new Error("Unexpected Google sign-in URL");
    // The state cookie ties Google's answer to this browser (CSRF protection for the callback).
    applySetCookies(result.headers.get("set-cookie"), ctx.cookies);
    return { url };
  },
} satisfies GuardDefinition<typeof startGoogleSchema, { url: string }>;

// ─── Link Google to a signed-in account (AUTH-04) ──────────────────────────

const linkGoogleSchema = z.object({ currentPassword: z.string().min(1, "Enter your current password").max(128) });

/** [TBC] Not set by the SRD: password guesses here are limited per user. */
const LINK_GOOGLE_RULE = { limit: 5, windowMs: HOUR_MS };

/**
 * AUTH-04: "If the email matches an existing password account, require the user to
 * log in with the password once to link." Linking asks for the password again even
 * though the person is signed in, so a borrowed or stolen session can't attach
 * someone else's Google account. Better Auth then checks the Google email matches.
 */
export const linkGoogleDefinition = {
  name: "auth.google.link",
  access: { kind: "authenticated" },
  input: linkGoogleSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (!googleProviderOptions(ctx.deps.env)) throw new AppError("NOT_FOUND", "Google sign-in isn't available.");
    const limited = await hitRateLimit("auth.google.link.user", user.id, LINK_GOOGLE_RULE, ctx.deps.clock);
    if (!limited.allowed) throw new AppError("RATE_LIMITED", "Too many attempts. Try again in an hour.");

    const credential = await mongoose.connection
      .collection<{ userId: string; providerId: string; password?: string | null }>("accounts")
      .findOne({ userId: user.id, providerId: "credential" });
    if (!credential?.password) throw new AppError("FORBIDDEN", "This account doesn't have a password to confirm with.");
    if (!(await verifyPassword({ hash: credential.password, password: input.currentPassword }))) {
      const message = "Your current password is incorrect.";
      throw new AppError("VALIDATION_FAILED", message, [{ field: "currentPassword", code: "invalid_password", message }]);
    }

    const result = await getAuth(ctx.deps).api.linkSocialAccount({
      body: { provider: "google", callbackURL: "/settings?linked=google", errorCallbackURL: "/settings", disableRedirect: true },
      headers: authHeaders(ctx.headers, ctx.meta),
      returnHeaders: true,
    });
    const url = result.response.url;
    if (typeof url !== "string" || !url.startsWith(GOOGLE_AUTHORIZE_URL)) throw new Error("Unexpected Google sign-in URL");
    applySetCookies(result.headers.get("set-cookie"), ctx.cookies);
    return { url };
  },
} satisfies GuardDefinition<typeof linkGoogleSchema, { url: string }>;

// ─── Finish your account (Google sign-ups, SRD 3.3 step 1) ─────────────────

export const finishAccountDefinition = {
  name: "auth.finish-account",
  access: { kind: "profile-incomplete" },
  input: finishAccountSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const age = ageOn(input.dateOfBirth, now);
    if (age < MIN_SIGN_UP_AGE || age > MAX_SIGN_UP_AGE) {
      const message = `You must be between ${MIN_SIGN_UP_AGE} and ${MAX_SIGN_UP_AGE} to create an account.`;
      throw new AppError("VALIDATION_FAILED", message, [{ field: "dateOfBirth", code: "age_out_of_range", message }]);
    }
    // Under-18s wait for guardian consent (SRD 3.3 step 4); Google already verified the email.
    const status = statusAfterEmailConfirmed(input.dateOfBirth, now);
    const updated = await UserModel.updateOne(
      { _id: user.id, status: "pending_profile" },
      {
        $set: {
          name: input.name,
          dateOfBirth: input.dateOfBirth,
          countryCode: input.countryCode,
          termsVersion: CURRENT_TERMS_VERSION,
          termsAcceptedAt: now,
          status,
          updatedAt: now,
        },
      },
    );
    if (updated.modifiedCount === 0) throw new AppError("FORBIDDEN", "Your account is already set up.");
    await recordAudit({
      actor: actorOf(user),
      action: "user.profile_completed",
      targetType: "user",
      targetId: user.id,
      meta: ctx.meta,
      after: { status, termsVersion: CURRENT_TERMS_VERSION },
    });
    if (user.role === "student") {
      const account = await UserModel.findById(user.id, { email: 1 }).lean();
      if (account) await convertLeadForVerifiedUser({ id: user.id, email: account.email }, ctx.deps);
    }
    return { home: homePathFor(user.role) };
  },
} satisfies GuardDefinition<typeof finishAccountSchema, { home: string }>;

// ─── Google's redirect back to us: GET /api/auth/callback/google ───────────

/** The parameters Better Auth reads; the rest of Google's are validated and dropped. */
const FORWARDED_PARAMS = ["code", "state", "error", "error_description", "iss"] as const;

export const googleCallbackDefinition = {
  name: "auth.google.callback",
  access: { kind: "public" },
  input: googleCallbackQuerySchema,
  // [TBC] Not set by the SRD.
  rateLimit: { limit: 30, windowMs: 15 * MINUTE_MS },
  handler: async (input, ctx) => {
    const params = new URLSearchParams();
    for (const key of FORWARDED_PARAMS) {
      const value = input[key];
      if (value) params.set(key, value);
    }
    // Better Auth checks the state against this browser's state cookie, exchanges the code,
    // verifies the ID token (src/lib/auth/google.ts) and answers with a redirect.
    const request = new Request(`${ctx.deps.env.appUrl}${GOOGLE_REDIRECT_PATH}?${params.toString()}`, {
      method: "GET",
      headers: authHeaders(ctx.headers, ctx.meta),
    });
    return getAuth(ctx.deps).handler(request);
  },
} satisfies GuardDefinition<typeof googleCallbackQuerySchema, Response>;
