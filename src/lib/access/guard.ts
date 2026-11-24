import { z } from "zod";

import { getSessionUser, type SessionLookup, type SessionUser } from "@/lib/auth/session";
import { PROFILE_INCOMPLETE_STATUSES, SIGNED_IN_OR_PROFILE_STATUSES, SIGNED_IN_STATUSES } from "@/lib/auth/user.model";
import { AppError, type ErrorBody, toErrorBody } from "@/lib/errors/app-error";
import type { CookieJar } from "@/lib/http/cookie-jar";
import type { RequestMeta } from "@/lib/http/request-meta";
import type { Permission } from "@/lib/permissions/permissions";
import { withJobLock } from "@/lib/guard/job-lock";
import { hitRateLimit, type RateLimitRule } from "@/lib/rate-limit/rate-limit";
import type { ServerDeps } from "@/lib/server-deps";

import { verifyJobSecret } from "./job-secret";

/**
 * Who may call an action or route (SRD golden rule "deny by default", RBAC-01).
 * - public: anyone (listed as public in the SRD: enquiries, content, cost calculator…).
 * - authenticated: any signed-in user (self-service actions on their own data).
 * - permission: a signed-in user whose role grants that permission.
 * - profile-incomplete: only a user who signed up with Google and hasn't finished
 *   the account yet (AUTH-04); such users count as signed out for every other rule.
 * - mfa-pending: only an Admin/Super Admin who passed the password step and still
 *   owes the two-step code (RBAC-04); signed out for every other rule.
 * Ownership (which records) is checked in the handler (RBAC-02).
 */
export type AccessRule =
  | { kind: "public" }
  | { kind: "authenticated" }
  | { kind: "permission"; permission: Permission }
  | { kind: "profile-incomplete" }
  | { kind: "mfa-pending" }
  // A scheduled job, proved by `Authorization: Bearer <JOB_SECRET>`; no user session.
  | { kind: "job" };


export type GuardContext = {
  meta: RequestMeta;
  /** The incoming request headers (cookies, user agent). Never trust X-Forwarded-For from here: use meta.ip. */
  headers: Headers;
  /** The signed-in user; always set for "authenticated", "permission" and "profile-incomplete" access. */
  user: SessionUser | null;
  deps: ServerDeps;
  cookies: CookieJar;
  /** Runs work after the response is sent, so response time can't reveal which branch ran. */
  defer: (task: () => Promise<void>) => void;
};

export type GuardDefinition<TSchema extends z.ZodType, TResult> = {
  /** Stable name, used in logs and as the rate-limit bucket, e.g. "leads.submit". */
  name: string;
  access: AccessRule;
  /** Every input is untrusted. Unknown fields, at any depth, are rejected (SRD 5.3 whitelist mode). */
  input: TSchema;
  rateLimit?: RateLimitRule;
  /** Business logic. Scope every query by the caller and return 404 for other people's records (RBAC-02). */
  handler: (input: z.output<TSchema>, ctx: GuardContext) => Promise<TResult>;
};

export type GuardFailure = {
  ok: false;
  status: number;
  error: ErrorBody["error"];
  retryAfterSeconds?: number;
};

export type GuardOutcome<T> = { ok: true; data: T } | GuardFailure;

export type GuardRequest = {
  headers: Headers;
  meta: RequestMeta;
  /** Opens the database, only after the caller has been allowed in. */
  prepare?: () => Promise<void>;
  cookies: CookieJar;
  defer: (task: () => Promise<void>) => void;
};

/**
 * Fields the client sent that the schema doesn't know, at any depth (SRD 5.3:
 * rejected, not ignored). Returns dotted paths such as "address.isAdmin".
 * Plain z.object() would silently strip them; this check runs first instead.
 */
export function unknownKeyPaths(schema: z.core.$ZodType, raw: unknown, path: string[] = []): string[] {
  const inner = unwrap(schema);
  if (inner instanceof z.ZodArray) {
    if (!Array.isArray(raw)) return [];
    const element: z.core.$ZodType = inner.element;
    return raw.flatMap((item, index) => unknownKeyPaths(element, item, [...path, String(index)]));
  }
  if (!(inner instanceof z.ZodObject) || typeof raw !== "object" || raw === null || Array.isArray(raw)) return [];
  const shape: Record<string, z.core.$ZodType> = inner.shape;
  const record: Record<string, unknown> = Object.fromEntries(Object.entries(raw));
  return Object.keys(record).flatMap((key) => {
    const child = Object.hasOwn(shape, key) ? shape[key] : undefined;
    if (!child) return [[...path, key].join(".")];
    return unknownKeyPaths(child, record[key], [...path, key]);
  });
}

/** Looks through optional/nullable/default/pipe wrappers to the schema that checks the shape. */
function unwrap(schema: z.core.$ZodType): z.core.$ZodType {
  let current: z.core.$ZodType = schema;
  for (let depth = 0; depth < 20; depth += 1) {
    if (
      current instanceof z.ZodOptional ||
      current instanceof z.ZodNullable ||
      current instanceof z.ZodDefault ||
      current instanceof z.ZodPrefault ||
      current instanceof z.ZodReadonly ||
      current instanceof z.ZodCatch
    ) {
      current = current.unwrap();
    } else if (current instanceof z.ZodPipe) {
      current = current.in;
    } else {
      return current;
    }
  }
  return current;
}

/**
 * The one access check every Server Action and Route Handler goes through:
 * validate → authenticate → authorise → open the database → rate limit →
 * handler (ownership). Authentication opens the database only when the
 * request carries a session cookie. Fails closed: any unexpected error becomes a generic 500.
 */
export async function runGuarded<TSchema extends z.ZodType, TResult>(
  definition: GuardDefinition<TSchema, TResult>,
  rawInput: unknown,
  request: GuardRequest,
  deps: ServerDeps,
): Promise<GuardOutcome<TResult>> {
  try {
    // 1. Validate (unknown fields first, at any depth, then the schema).
    const extra = unknownKeyPaths(definition.input, rawInput);
    if (extra.length > 0) {
      throw new AppError(
        "VALIDATION_FAILED",
        "Some fields are not valid.",
        extra.map((field) => ({ field, code: "unrecognized_key", message: "This field isn't accepted" })),
      );
    }
    const parsed = definition.input.safeParse(rawInput);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_FAILED",
        "Some fields are not valid.",
        parsed.error.issues.map((issue) => ({
          field: issue.path.map(String).join(".") || undefined,
          // A rule can name its own code (e.g. "deadline_after_start") through params.code.
          code: issue.code === "custom" && typeof issue.params?.code === "string" ? issue.params.code : issue.code,
          message: issue.message,
        })),
      );
    }

    // 2–3. Authenticate and authorise. Sessions live in the database, but a caller
    // without a session cookie is refused before any database work.
    const user = await authorise(definition.access, request.headers, {
      deps,
      country: request.meta.country ?? null,
      prepare: request.prepare,
      defer: request.defer,
    });

    await request.prepare?.();

    // 4. Rate limit (MongoDB counters, so it holds across server instances).
    if (definition.rateLimit) {
      const result = await hitRateLimit(definition.name, request.meta.ip, definition.rateLimit, deps.clock);
      if (!result.allowed) {
        const failure = fail(new AppError("RATE_LIMITED", "Too many requests. Please try again later."), request.meta);
        return { ...failure, retryAfterSeconds: result.retryAfterSeconds };
      }
    }

    // 5. Handler, which checks ownership of the exact records it touches.
    const run = () =>
      definition.handler(parsed.data, {
        meta: request.meta,
        headers: request.headers,
        user,
        deps,
        cookies: request.cookies,
        defer: request.defer,
      });
    // GUARD-10: scheduled jobs never overlap and have a time limit.
    const data = definition.access.kind === "job" ? await withJobLock(definition.name, deps.clock.now(), run) : await run();
    return { ok: true, data };
  } catch (error) {
    return fail(error, request.meta);
  }
}

async function authorise(access: AccessRule, headers: Headers, lookup: SessionLookup): Promise<SessionUser | null> {
  switch (access.kind) {
    case "job":
      if (!verifyJobSecret(headers, lookup.deps.env.jobSecret)) throw new AppError("UNAUTHENTICATED", "Not allowed.");
      return null;
    case "public":
      return getSessionUser(headers, lookup);
    case "authenticated": {
      const user = await getSessionUser(headers, lookup);
      if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
      return user;
    }
    case "permission": {
      const user = await getSessionUser(headers, lookup);
      if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
      if (!user.permissions.has(access.permission)) throw new AppError("FORBIDDEN", "You don't have access to this.");
      return user;
    }
    case "profile-incomplete": {
      const user = await getSessionUser(headers, lookup, SIGNED_IN_OR_PROFILE_STATUSES);
      if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
      if (!PROFILE_INCOMPLETE_STATUSES.has(user.status)) throw new AppError("FORBIDDEN", "Your account is already set up.");
      return user;
    }
    case "mfa-pending": {
      const user = await getSessionUser(headers, lookup, SIGNED_IN_STATUSES, "pending");
      if (!user) throw new AppError("UNAUTHENTICATED", "Sign in again to continue.");
      return user;
    }
  }
}

function fail(error: unknown, meta: RequestMeta): GuardFailure {
  const { status, body } = toErrorBody(error, meta.requestId);
  return { ok: false, status, error: body.error };
}

// Marker so the RBAC-01 registry test can prove every exported action and route went through this check.
const GUARDED = Symbol.for("admission-architect.guarded");

export function markGuarded<T extends object>(target: T, name: string): T {
  Object.defineProperty(target, GUARDED, { value: name, enumerable: false });
  return target;
}

export function guardedName(target: unknown): string | null {
  if (typeof target !== "function") return null;
  const value: unknown = Reflect.get(target, GUARDED);
  return typeof value === "string" ? value : null;
}
