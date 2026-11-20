import "server-only";

import { cookies, headers } from "next/headers";
import { cache } from "react";

import { deferAfterResponse } from "@/lib/access/defer";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { resolveClientCountry } from "@/lib/http/request-meta";
import { getServerDeps } from "@/lib/server-deps";

import { getSessionUser, type SessionUser } from "./session";
import { type AccountStatus, SIGNED_IN_OR_PROFILE_STATUSES, SIGNED_IN_STATUSES } from "./user.model";

/**
 * The signed-in user for Server Components and layouts (once per request).
 * Same rules as the shared access check. A layout check alone never protects
 * data: Server Actions and Route Handlers check again (RBAC-01).
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => readUser(SIGNED_IN_STATUSES));

/**
 * Like getCurrentUser, but also returns someone who signed up with Google and
 * hasn't finished the account yet (status pending_profile, AUTH-04). Only for
 * the pages that route them: /continue and /finish-account.
 */
export const getCurrentUserOrProfile = cache(async (): Promise<SessionUser | null> => readUser(SIGNED_IN_OR_PROFILE_STATUSES));

/** An Admin/Super Admin who passed the password and still owes the two-step code (RBAC-04). For /two-step only. */
export const getCurrentMfaPendingUser = cache(async (): Promise<SessionUser | null> => readUser(SIGNED_IN_STATUSES, "pending"));

async function readUser(statuses: ReadonlySet<AccountStatus>, mfa: "verified" | "pending" = "verified"): Promise<SessionUser | null> {
  // The Cookie header as this request has changed it. After a Server Action signs
  // out, Next re-renders the page in the same request and headers() still holds the
  // old cookie, which looked like a stolen session being reused (2026-11-20).
  const requestHeaders = new Headers(await headers());
  requestHeaders.set("cookie", (await cookies()).toString());
  const deps = getServerDeps();
  return getSessionUser(
    requestHeaders,
    {
      deps,
      // Only the country is needed here (no request id: generating one reads the clock while prerendering).
      country: resolveClientCountry(requestHeaders, deps.env.onVercel),
      prepare: () => prepareDatabase(deps),
      defer: deferAfterResponse,
    },
    statuses,
    mfa,
  );
}
