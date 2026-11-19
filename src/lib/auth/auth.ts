import "server-only";

import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import mongoose from "mongoose";
import { v7 as uuidv7 } from "uuid";

import type { AppEnvConfig } from "@/config/env";
import { DAY_MS } from "@/lib/time/clock";

import "./auth-indexes";
import { hashPassword, verifyPassword } from "./password";
import "./user.model";

/** Development/test only (env.ts requires AUTH_SECRET in staging and production). */
const LOCAL_ONLY_SECRET = "local-development-secret-not-for-real-use-0000";

/**
 * Header our own code sets with the client IP we trust (src/lib/http/request-meta.ts),
 * so Better Auth never reads a spoofable X-Forwarded-For itself. Incoming
 * requests have it stripped first (see `authHeaders`).
 */
export const CLIENT_IP_HEADER = "x-aa-client-ip";

/** SRD 4.1: students stay signed in 30 days, sliding. (Staff 8 hours: AUTH branch 2.) */
const SESSION_SECONDS = (30 * DAY_MS) / 1000;

function createAuth(env: AppEnvConfig, client: mongoose.mongo.MongoClient) {
  const isLocal = env.appEnv === "development" || env.appEnv === "test";
  return betterAuth({
    appName: "Admission Architect",
    baseURL: env.appUrl,
    basePath: "/api/auth",
    secret: env.authSecret ?? LOCAL_ONLY_SECRET,
    // Transactions need the client (Atlas and the test database are replica sets).
    database: mongodbAdapter(client.db(), { client }),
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
    emailAndPassword: {
      enabled: true,
      // Also makes sign-up answer identically whether or not the email exists (AUTH-01).
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      password: { hash: hashPassword, verify: verifyPassword },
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
    session: { modelName: "sessions", expiresIn: SESSION_SECONDS, updateAge: DAY_MS / 1000 },
    account: { modelName: "accounts" },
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

/** One instance per MongoDB client (dev hot reload and tests can swap the connection). */
const instances = new WeakMap<object, Auth>();

/** The Better Auth instance. Call only after the database is connected (the shared access check does that). */
export function getAuth(env: AppEnvConfig): Auth {
  const client = mongoose.connection.getClient();
  let auth = instances.get(client);
  if (!auth) {
    auth = createAuth(env, client);
    instances.set(client, auth);
  }
  return auth;
}

/**
 * Headers to pass to `auth.api.*`: the caller's headers (cookies, user agent)
 * with our trusted client IP, never one the client sent.
 */
export function authHeaders(incoming: Headers, ip: string | null): Headers {
  const headers = new Headers(incoming);
  headers.delete(CLIENT_IP_HEADER);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  return headers;
}
