import "server-only";

import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import mongoose from "mongoose";
import { v7 as uuidv7 } from "uuid";

import { studentSignUpOpen } from "@/config/env";

import { convertLeadForVerifiedUser } from "@/features/leads/server/lead-conversion";
import { recordAudit } from "@/lib/audit/record-audit";
import type { RequestMeta } from "@/lib/http/request-meta";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, MINUTE_MS } from "@/lib/time/clock";

import { MFA_REQUIRED_ROLES } from "@/lib/permissions/roles";

import "./auth-indexes";
import { googleProviderOptions } from "./google";
import { endLoginLock } from "./login-lock";
import { hashPassword, verifyPassword } from "./password";
import { revokeSessions } from "./revoked-sessions";
import { PROFILE_INCOMPLETE_STATUSES, SIGNED_IN_STATUSES, statusAfterEmailConfirmed, UserModel } from "./user.model";

/** Development/test only (env.ts requires AUTH_SECRET in staging and production). */
const LOCAL_ONLY_SECRET = "local-development-secret-not-for-real-use-0000";

/**
 * Header our own code sets with the client IP we trust (src/lib/http/request-meta.ts),
 * so Better Auth never reads a spoofable X-Forwarded-For itself. Incoming
 * requests have it stripped first (see `authHeaders`).
 */
export const CLIENT_IP_HEADER = "x-aa-client-ip";
/** Same idea for the device country (AUTH-05), set only from our trusted resolution. */
export const CLIENT_COUNTRY_HEADER = "x-aa-client-country";

/**
 * SRD 4.1: students, parents and partners stay signed in 30 days, sliding.
 * Staff get 8 hours and admins a 30-minute idle limit, enforced by
 * src/lib/auth/session-policy.ts on every session read.
 */
const SESSION_SECONDS = (30 * DAY_MS) / 1000;
/** AUTH-07: reset links expire after 30 minutes. */
const RESET_LINK_SECONDS = (30 * MINUTE_MS) / 1000;

type AuthDeps = Pick<ServerDeps, "env" | "clock" | "email">;

/**
 * The app secret (AUTH_SECRET outside local). Also keys sealed TOTP seeds (RBAC-04),
 * saved assistant chats (KB-06) and certificate codes (VINT-07). QA bug #22: never
 * fall back to the development secret in staging or production. AUTH_SECRET is
 * blanked during `next build` (R92), so anything sealed then would be unreadable later.
 */
export function appSecretFor(env: Pick<ServerDeps["env"], "authSecret" | "appEnv">): string {
  if (env.authSecret) return env.authSecret;
  if (env.appEnv === "development" || env.appEnv === "test") return LOCAL_ONLY_SECRET;
  throw new Error("AUTH_SECRET is not set");
}

/** True when Better Auth is running its OAuth callback (Sign in with Google, AUTH-04). */
function isOAuthCallback(context: { path?: string } | null | undefined): boolean {
  return typeof context?.path === "string" && context.path.startsWith("/callback/");
}

/**
 * R31: a sign-in provider's tokens are blanked before an account record is written (password
 * records have none). Set to null, not left out: Better Auth merges a hook's data into the record.
 */
export function withoutProviderTokens<T extends Record<string, unknown>>(account: T): T {
  if (account.providerId === "credential") return account;
  return { ...account, accessToken: null, refreshToken: null, idToken: null };
}

function createAuth(deps: AuthDeps, client: mongoose.mongo.MongoClient) {
  const { env, clock } = deps;
  const isLocal = env.appEnv === "development" || env.appEnv === "test";
  const google = googleProviderOptions(env);
  return betterAuth({
    appName: "Admission Architect",
    baseURL: env.appUrl,
    basePath: "/api/auth",
    secret: appSecretFor(env),
    // Transactions need the client (Atlas and the test database are replica sets).
    // Same database as mongoose: client.db() alone falls back to the link's name, or
    // MongoDB's "test" when the link names none and MONGODB_DB is set (R109, 2026-12-02).
    database: mongodbAdapter(client.db(mongoose.connection.db?.databaseName), { client }),
    telemetry: { enabled: false },
    // Only the library's own message: its extra arguments can carry database errors
    // that include emails (e.g. duplicate-key details), which must not reach the logs.
    logger: {
      level: "error",
      log: (level, message) => console.error(JSON.stringify({ level, event: "better_auth", message })),
    },
    // Our own MongoDB rate limits run in the shared access check instead.
    rateLimit: { enabled: false },
    trustedOrigins: [env.appUrl],
    // Failed Google sign-ins land on the login page with ?error=<code>.
    onAPIError: { errorURL: `${env.appUrl}/login` },
    socialProviders: google ? { google } : {},
    emailAndPassword: {
      enabled: true,
      // Also makes sign-up answer identically whether or not the email exists (AUTH-01).
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: RESET_LINK_SECONDS,
      // We end the sessions ourselves in onPasswordReset, recording them as revoked (SRD 4.1 step 5).
      revokeSessionsOnPasswordReset: false,
      password: { hash: hashPassword, verify: verifyPassword },
      sendResetPassword: async ({ user, token }) => {
        // The token rides in the #fragment, which browsers never send to the server, so it can't
        // land in host or proxy request logs (decision #7, 6 Dec). The page reads it in the browser.
        const url = `${env.appUrl}/reset-password#token=${encodeURIComponent(token)}`;
        await deps.email.send({
          to: user.email,
          subject: "Reset your password",
          text: [
            `Hi ${user.name},`,
            "",
            "Use this link to choose a new password for your Admission Architect account:",
            url,
            "",
            "The link works once and expires in 30 minutes. Resetting signs you out on every device.",
            "If you didn't ask for this, you can ignore this email; your password stays the same.",
          ].join("\n"),
        });
      },
      onPasswordReset: async ({ user }) => {
        const now = clock.now();
        await revokeSessions(user.id, "password_reset", clock);
        // The lockout email tells people to reset; after a reset the lock has done its job,
        // and the failed-attempt count starts again (QA #1).
        await endLoginLock(user.email, clock);
        // A reset proves the person controls the email, so it also confirms it.
        const record = await UserModel.findById(user.id).lean();
        if (record?.status === "pending_verification") {
          await UserModel.updateOne(
            { _id: record._id, status: "pending_verification" },
            { $set: { emailVerified: true, status: statusAfterEmailConfirmed(record.dateOfBirth, now), updatedAt: now } },
          );
          if (record.role === "student") await convertLeadForVerifiedUser({ id: record._id, email: record.email }, { clock });
        }
        await recordAudit({ actor: { type: "user", id: user.id, role: record?.role ?? "student" }, action: "auth.password_reset", targetType: "user", targetId: user.id });
      },
    },
    // Verification links are our own (single-use, hashed, 24 h: AUTH-02), not Better Auth's reusable JWTs.
    emailVerification: { sendOnSignUp: false, sendOnSignIn: false, autoSignInAfterVerification: false },
    user: {
      modelName: "users",
      additionalFields: {
        role: { type: "string", required: true, defaultValue: "student", input: false },
        status: { type: "string", required: true, defaultValue: "pending_verification", input: false },
        // input: true only because our sign-up Server Action passes them; no HTTP route exposes sign-up.
        dateOfBirth: { type: "string", required: false, input: true, returned: false },
        countryCode: { type: "string", required: false, input: true, returned: false },
        termsVersion: { type: "string", required: false, input: true, returned: false },
        termsAcceptedAt: { type: "date", required: false, input: true, returned: false },
      },
    },
    session: {
      modelName: "sessions",
      expiresIn: SESSION_SECONDS,
      updateAge: DAY_MS / 1000,
      additionalFields: {
        // AUTH-05 device record (user agent and IP are Better Auth's own fields).
        country: { type: "string", required: false, input: false },
        signedInAt: { type: "date", required: false, input: false },
        lastSeenAt: { type: "date", required: false, input: false },
        // RBAC-04: set once an Admin/Super Admin passes the two-step code; null until then.
        mfaVerifiedAt: { type: "date", required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          // AUTH-04 / SRD 3.3: Google has verified the email; date of birth, country and Terms come next.
          before: async (user, context) => {
            if (!isOAuthCallback(context)) return;
            // Backstop for disableImplicitSignUp (src/lib/auth/google.ts): no new Google accounts while closed.
            if (!studentSignUpOpen(env)) return false;
            return { data: { ...user, role: "student", status: "pending_profile", emailVerified: true } };
          },
          after: async (user, context) => {
            if (!isOAuthCallback(context)) return;
            await recordAudit({
              actor: { type: "user", id: user.id, role: "student" },
              action: "user.registered",
              targetType: "user",
              targetId: user.id,
              after: { method: "google", status: "pending_profile" },
            });
          },
        },
      },
      account: {
        // R31: we only use Google to know who someone is, during the callback itself. The
        // access, refresh and ID tokens are never read later, so they're never stored.
        create: {
          before: async (account) => ({ data: withoutProviderTokens(account) }),
          after: async (account, context) => {
            // Google is added to an account with a password only by the explicit link in
            // Settings → Security; a Google sign-up has no password and is audited as user.registered.
            if (!isOAuthCallback(context) || account.providerId !== "google") return;
            const hasPassword = await mongoose.connection.collection("accounts").countDocuments({ userId: account.userId, providerId: "credential" }, { limit: 1 });
            const user = await UserModel.findById(account.userId).select({ role: 1 }).lean();
            if (!user || hasPassword === 0) return;
            await recordAudit({ actor: { type: "user", id: account.userId, role: user.role }, action: "auth.google_linked", targetType: "user", targetId: account.userId });
          },
        },
        update: {
          before: async (account) => ({ data: withoutProviderTokens(account) }),
        },
      },
      session: {
        create: {
          before: async (session, context) => {
            if (isOAuthCallback(context)) {
              // Same rules as password sign-in: no suspended or deactivated accounts, and
              // no Admin/Super Admin until two-factor exists (SRD 3.2).
              const user = await UserModel.findById(session.userId).select({ role: 1, status: 1 }).lean();
              const allowed = user && (SIGNED_IN_STATUSES.has(user.status) || PROFILE_INCOMPLETE_STATUSES.has(user.status));
              if (!user || !allowed || MFA_REQUIRED_ROLES.has(user.role)) return false;
            }
            const now = clock.now();
            const country = context?.headers?.get(CLIENT_COUNTRY_HEADER) ?? null;
            return { data: { ...session, country, signedInAt: now, lastSeenAt: now } };
          },
          after: async (session, context) => {
            if (!isOAuthCallback(context)) return;
            const user = await UserModel.findById(session.userId).select({ role: 1 }).lean();
            await recordAudit({
              actor: { type: "user", id: session.userId, role: user?.role ?? "student" },
              action: "auth.login",
              targetType: "user",
              targetId: session.userId,
              after: { method: "google" },
            });
          },
        },
      },
    },
    account: {
      modelName: "accounts",
      // R31 belt and braces: if a token is ever stored, it is encrypted with the auth secret.
      encryptOAuthTokens: true,
      // AUTH-04: never attach Google to an existing account on its own. The owner signs in
      // with their password and links Google from Settings (prevents account takeover).
      accountLinking: { enabled: true, disableImplicitLinking: true, requireLocalEmailVerified: true, allowDifferentEmails: false },
    },
    verification: { modelName: "verifications", storeIdentifier: "hashed" },
    advanced: {
      cookiePrefix: "aa",
      useSecureCookies: !isLocal,
      database: { generateId: () => uuidv7() },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** One instance per MongoDB client and dependency set (dev hot reload and tests can swap them). */
const instances = new WeakMap<object, WeakMap<AuthDeps, Auth>>();

/** The Better Auth instance. Call only after the database is connected (the shared access check does that). */
export function getAuth(deps: AuthDeps): Auth {
  const client = mongoose.connection.getClient();
  let byDeps = instances.get(client);
  if (!byDeps) {
    byDeps = new WeakMap();
    instances.set(client, byDeps);
  }
  let auth = byDeps.get(deps);
  if (!auth) {
    auth = createAuth(deps, client);
    byDeps.set(deps, auth);
  }
  return auth;
}

/**
 * Headers to pass to `auth.api.*`: the caller's headers (cookies, user agent)
 * with our trusted client IP and country, never ones the client sent.
 */
export function authHeaders(incoming: Headers, meta: Pick<RequestMeta, "ip" | "country">): Headers {
  const headers = new Headers(incoming);
  headers.delete(CLIENT_IP_HEADER);
  headers.delete(CLIENT_COUNTRY_HEADER);
  if (meta.ip) headers.set(CLIENT_IP_HEADER, meta.ip);
  if (meta.country) headers.set(CLIENT_COUNTRY_HEADER, meta.country);
  return headers;
}
