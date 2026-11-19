import "server-only";

import { cookies, headers } from "next/headers";
import type { z } from "zod";

import { type ErrorBody, toErrorBody } from "@/lib/errors/app-error";
import { type CookieJar, expiredCookieOptions } from "@/lib/http/cookie-jar";
import { requestMetaFromHeaders, resolveRequestId } from "@/lib/http/request-meta";
import { getServerDeps, type ServerDeps } from "@/lib/server-deps";

import { type GuardDefinition, markGuarded, runGuarded } from "./guard";
import { deferAfterResponse } from "./defer";
import { prepareDatabase } from "./prepare-database";

/**
 * What a form may send: the schema's input shape with enums and literals
 * widened to plain strings/booleans. The server validates everything anyway,
 * and forms legitimately hold not-yet-valid values (e.g. an unselected <select>).
 */
export type LooseInput<T> = T extends string
  ? string
  : T extends boolean
    ? boolean
    : T extends number
      ? number
      : T extends readonly (infer U)[]
        ? LooseInput<U>[]
        : T extends object
          ? { [K in keyof T]: LooseInput<T[K]> }
          : T;

/** What a Server Action returns to the browser. Errors are values, not throws. */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ErrorBody["error"] };

/**
 * Wraps a Server Action in the shared access check. Server Actions are public
 * HTTP endpoints (risk A2): never export one from a "use server" file without this.
 * Next.js already rejects cross-origin action calls (Origin vs Host check).
 */
export function defineAction<TSchema extends z.ZodType, TResult>(
  definition: GuardDefinition<TSchema, TResult>,
): (input: LooseInput<z.input<TSchema>>) => Promise<ActionResult<TResult>> {
  const action = async (input: LooseInput<z.input<TSchema>>): Promise<ActionResult<TResult>> => {
    const requestHeaders = await headers();
    const cookieStore = await cookies();
    let deps: ServerDeps;
    try {
      deps = getServerDeps();
    } catch (error) {
      // Misconfigured server: the standard body, with details in the server log only.
      return { ok: false, error: toErrorBody(error, resolveRequestId(requestHeaders)).body.error };
    }
    const meta = requestMetaFromHeaders(requestHeaders, deps.env.trustProxyHops, deps.env.onVercel);
    const jar: CookieJar = {
      get: (name) => cookieStore.get(name)?.value,
      set: (name, value, options) => {
        cookieStore.set(name, value, options);
      },
      delete: (name) => {
        // Expire with matching flags: cookies().delete(name) omits Secure, which
        // browsers reject for our __Secure- session cookies (they'd survive logout).
        cookieStore.set(name, "", expiredCookieOptions(name));
      },
    };
    const outcome = await runGuarded(
      definition,
      input,
      { headers: requestHeaders, meta, prepare: () => prepareDatabase(deps), cookies: jar, defer: deferAfterResponse },
      deps,
    );
    return outcome.ok ? { ok: true, data: outcome.data } : { ok: false, error: outcome.error };
  };
  return markGuarded(action, definition.name);
}
