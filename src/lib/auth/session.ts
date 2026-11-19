import "server-only";

import { getSessionCookie } from "better-auth/cookies";
import { z } from "zod";

import type { AppEnvConfig } from "@/config/env";
import type { Permission } from "@/lib/permissions/permissions";
import { permissionsFor, ROLES, type Role } from "@/lib/permissions/roles";

import { getAuth } from "./auth";
import { ACCOUNT_STATUSES, type AccountStatus, SIGNED_IN_STATUSES } from "./user.model";

/** The signed-in caller, as seen by the shared access check. */
export type SessionUser = {
  id: string;
  role: Role;
  status: AccountStatus;
  permissions: ReadonlySet<Permission>;
};

export type SessionLookup = {
  env: AppEnvConfig;
  /** Opens the database; only called when the request carries a session cookie. */
  prepare?: () => Promise<void>;
};

const sessionUserSchema = z.object({
  id: z.string().min(1),
  role: z.enum(ROLES),
  status: z.enum(ACCOUNT_STATUSES),
});

/**
 * Reads the signed-in user from the request's database session (SRD 4.1,
 * decision #12 Better Auth). Requests without a session cookie are answered
 * without touching the database. Only accounts whose status counts as signed
 * in are returned: pending verification, suspended or deactivated accounts
 * are treated as signed out.
 */
export async function getSessionUser(headers: Headers, lookup: SessionLookup): Promise<SessionUser | null> {
  if (!getSessionCookie(headers, { cookiePrefix: "aa" })) return null;
  await lookup.prepare?.();
  const session = await getAuth(lookup.env).api.getSession({ headers, query: { disableCookieCache: true } });
  if (!session) return null;
  const parsed = sessionUserSchema.safeParse(session.user);
  if (!parsed.success || !SIGNED_IN_STATUSES.has(parsed.data.status)) return null;
  return { ...parsed.data, permissions: permissionsFor(parsed.data.role) };
}
