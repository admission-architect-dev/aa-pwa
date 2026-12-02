import type { z } from "zod";

import { type GuardDefinition, unknownKeyPaths } from "@/lib/access/guard";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { AppError, toErrorBody } from "@/lib/errors/app-error";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import { permissionsFor, type Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";
import { MINUTE_MS } from "@/lib/time/clock";

/**
 * Feature tests: runs a definition as a given user, with the same validation
 * (unknown fields rejected, then the schema) and access rule as the shared
 * check, but without signing in through Better Auth (covered by the auth tests).
 */
export type Outcome<T> = { ok: true; data: T } | { ok: false; status: number; code: string; message: string };

let counter = 0;

export async function runAs<TSchema extends z.ZodType, TResult>(
  definition: GuardDefinition<TSchema, TResult>,
  input: unknown,
  user: SessionUser | null,
  deps: ServerDeps,
): Promise<Outcome<TResult>> {
  counter += 1;
  const tasks: (() => Promise<void>)[] = [];
  try {
    const extra = unknownKeyPaths(definition.input, input);
    if (extra.length > 0) throw new AppError("VALIDATION_FAILED", `Unknown fields: ${extra.join(", ")}`);
    const parsed = definition.input.safeParse(input);
    if (!parsed.success) throw new AppError("VALIDATION_FAILED", parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
    const access = definition.access;
    if (access.kind === "authenticated" && !user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (access.kind === "permission") {
      if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
      if (!user.permissions.has(access.permission)) throw new AppError("FORBIDDEN", "You don't have access to this.");
    }
    const data = await definition.handler(parsed.data, {
      meta: { requestId: `as-user-${counter}`, ip: `198.51.100.${counter % 250}`, userAgent: "vitest", country: null },
      headers: new Headers(),
      user,
      deps,
      cookies: createMemoryCookieJar(),
      defer: (task) => tasks.push(task),
    });
    for (const task of tasks) await task();
    return { ok: true, data };
  } catch (error) {
    const { status, body } = toErrorBody(error, "test");
    if (status === 500) throw error;
    return { ok: false, status, code: body.error.code, message: body.error.message };
  }
}

/** Unwraps a successful outcome or fails the test with the error. */
export function expectOk<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Error(`Expected success, got ${outcome.status} ${outcome.code}: ${outcome.message}`);
  return outcome.data;
}

/** Inserts an active user with the given role and returns them as a session user. */
export async function makeUser(role: Role, overrides: Partial<{ name: string; email: string; status: string; dateOfBirth: string }> = {}): Promise<SessionUser> {
  counter += 1;
  const id = crypto.randomUUID();
  const now = new Date("2026-11-24T09:00:00Z");
  await UserModel.collection.insertOne({
    _id: id as never,
    name: overrides.name ?? `${role} ${counter}`,
    email: overrides.email ?? `${role}${counter}@example.com`,
    emailVerified: true,
    role,
    status: overrides.status ?? "active",
    dateOfBirth: overrides.dateOfBirth ?? "1999-01-01",
    countryCode: "PK",
    createdAt: now,
    updatedAt: now,
  });
  return { id, role, status: (overrides.status ?? "active") as SessionUser["status"], permissions: permissionsFor(role), sessionId: `session-${counter}` };
}

/** A test clock that tests can move forward. */
export function movableClock(start = "2026-11-24T09:00:00Z") {
  const state = { now: new Date(start) };
  return {
    clock: { now: () => state.now },
    set: (iso: string) => {
      state.now = new Date(iso);
    },
    advanceMinutes: (minutes: number) => {
      state.now = new Date(state.now.getTime() + minutes * MINUTE_MS);
    },
  };
}

/** Minimal deps for feature tests: test env, the given clock and an in-memory outbox. */
export function testDeps(uri: string, clock: { now: () => Date }, email?: ServerDeps["email"]) {
  const outbox: { to: string; subject: string; text: string }[] = [];
  const deps: ServerDeps = {
    env: {
      appEnv: "test",
      appUrl: "http://localhost:3000",
      trustProxyHops: 0,
      geoHost: null,
      mongodbUri: uri,
      authSecret: null,
      groqApiKey: null,
      turnstileSecretKey: null,
      turnstileSiteKey: null,
      resendApiKey: null,
      emailFrom: null,
      googleClientId: null,
      googleClientSecret: null,
      jobSecret: "test-job-secret-that-is-long-enough-000",
    },
    clock,
    email: email ?? { send: async (message) => void outbox.push(message) },
  };
  return { deps, outbox };
}
