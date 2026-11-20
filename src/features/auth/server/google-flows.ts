import "server-only";

import { z } from "zod";

import { googleCallbackQuerySchema } from "@/features/auth/schemas/auth.schema";
import type { GuardDefinition } from "@/lib/access/guard";
import { authHeaders, getAuth } from "@/lib/auth/auth";
import { GOOGLE_REDIRECT_PATH, googleProviderOptions } from "@/lib/auth/google";
import { AppError } from "@/lib/errors/app-error";
import { MINUTE_MS } from "@/lib/time/clock";

import { applySetCookies } from "./set-cookies";

const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/";

// ─── Start Sign in with Google (AUTH-04) ───────────────────────────────────

const startGoogleSchema = z.object({});

export const startGoogleSignInDefinition = {
  name: "auth.google.start",
  access: { kind: "public" },
  input: startGoogleSchema,
  // [TBC] Not set by the SRD.
  rateLimit: { limit: 20, windowMs: 15 * MINUTE_MS },
  handler: async (_input, ctx) => {
    if (!googleProviderOptions(ctx.deps.env)) throw new AppError("NOT_FOUND", "Google sign-in isn't available.");
    const result = await getAuth(ctx.deps).api.signInSocial({
      body: {
        provider: "google",
        callbackURL: "/continue",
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
