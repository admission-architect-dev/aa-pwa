import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { deferAfterResponse } from "@/lib/access/defer";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { requestMetaFromHeaders } from "@/lib/http/request-meta";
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
  const meta = requestMetaFromHeaders(requestHeaders, deps.env.trustProxyHops, deps.env.onVercel);
  return getSessionUser(requestHeaders, {
    deps,
    country: meta.country ?? null,
    prepare: () => prepareDatabase(deps),
    defer: deferAfterResponse,
  });
});
