import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { deferAfterResponse } from "@/lib/access/defer";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { resolveClientCountry } from "@/lib/http/request-meta";
import { getServerDeps } from "@/lib/server-deps";

import { getSessionUser, type SessionUser } from "./session";

/**
 * The signed-in user for Server Components and layouts (once per request).
 * Same rules as the shared access check. A layout check alone never protects
 * data: Server Actions and Route Handlers check again (RBAC-01).
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const requestHeaders = await headers();
  const deps = getServerDeps();
  return getSessionUser(requestHeaders, {
    deps,
    // Only the country is needed here (no request id: generating one reads the clock while prerendering).
    country: resolveClientCountry(requestHeaders, deps.env.onVercel),
    prepare: () => prepareDatabase(deps),
    defer: deferAfterResponse,
  });
});
