import "server-only";

import { getSessionCookie } from "better-auth/cookies";
import mongoose from "mongoose";
import { z } from "zod";

import type { Permission } from "@/lib/permissions/permissions";
import { permissionsFor, ROLES, type Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";

import { getAuth } from "./auth";
import { activateIfAdult } from "./guardian-consent";
import { findRevokedSession, notifyUnusualActivity, revokeSessions, tokenFromCookieValue } from "./revoked-sessions";
import { MFA_REQUIRED_ROLES } from "@/lib/permissions/roles";

import { sessionEndReason, shouldTouchLastSeen } from "./session-policy";
import { ACCOUNT_STATUSES, type AccountStatus, SIGNED_IN_STATUSES } from "./user.model";

/** The signed-in caller, as seen by the shared access check. Server-only: never send it to the browser whole. */
export type SessionUser = {
  id: string;
  role: Role;
  status: AccountStatus;
  permissions: ReadonlySet<Permission>;
  /** The current session's id ("this device" in the device list). */
  sessionId: string;
};

export type SessionLookup = {
  deps: Pick<ServerDeps, "env" | "clock" | "email">;
  /** The caller's country (AUTH-05 travel rule); null when unknown. */
  country?: string | null;
  /** Opens the database; only called when the request carries a session cookie. */
  prepare?: () => Promise<void>;
  /** Runs work after the response (emails). Without it, the work runs inline and is awaited. */
  defer?: (task: () => Promise<void>) => void;
};

const sessionDataSchema = z.object({
  session: z.object({
    id: z.string().min(1),
    token: z.string().min(1),
    country: z.string().nullish(),
    signedInAt: z.coerce.date().nullish(),
    lastSeenAt: z.coerce.date().nullish(),
    mfaVerifiedAt: z.coerce.date().nullish(),
  }),
  user: z.object({
    id: z.string().min(1),
    role: z.enum(ROLES),
    status: z.enum(ACCOUNT_STATUSES),
  }),
});

/**
 * Reads the signed-in user from the request's database session (SRD 4.1,
 * decision #12 Better Auth). Requests without a session cookie are answered
 * without touching the database. On top of Better Auth's own expiry it applies
 * our session rules (staff 8 hours, admin idle 30 minutes, country change) and
 * notices reuse of a session we ended (AUTH-05). Only accounts whose status
 * counts as signed in are returned (by default; `statuses` widens that for the
 * "profile-incomplete" access rule).
 */
export async function getSessionUser(
  headers: Headers,
  lookup: SessionLookup,
  statuses: ReadonlySet<AccountStatus> = SIGNED_IN_STATUSES,
  /**
   * RBAC-04: "verified" (default) refuses an Admin/Super Admin session whose two-step
   * code hasn't been checked; "pending" returns only such sessions (the mfa-pending rule).
   */
  mfa: "verified" | "pending" = "verified",
): Promise<SessionUser | null> {
  const cookieValue = getSessionCookie(headers, { cookiePrefix: "aa" });
  if (!cookieValue) return null;
  await lookup.prepare?.();
  const { deps } = lookup;
  const notify = async (userId: string, kind: "revoked_session_reused" | "country_change") => {
    const task = () => notifyUnusualActivity(userId, kind, { clock: deps.clock, email: deps.email, appUrl: deps.env.appUrl });
    if (lookup.defer) lookup.defer(task);
    else await task();
  };

  const data = await getAuth(deps).api.getSession({ headers, query: { disableCookieCache: true } });
  if (!data) {
    // No live session. A logged-out cookie is cleared from that browser, so seeing it again
    // means a copy is being used: tell the owner. Sessions ended from another device (sign out
    // a device, all devices, password change/reset) are still in those browsers: just refuse them.
    const revoked = await findRevokedSession(tokenFromCookieValue(cookieValue));
    if (revoked?.reason === "logout") await notify(revoked.userId, "revoked_session_reused");
    return null;
  }
  const parsed = sessionDataSchema.safeParse(data);
  if (!parsed.success) return null;
  const { session, user } = parsed.data;

  const now = deps.clock.now();
  const reason = sessionEndReason({
    role: user.role,
    signedInAt: session.signedInAt ?? null,
    lastSeenAt: session.lastSeenAt ?? null,
    sessionCountry: session.country ?? null,
    requestCountry: lookup.country ?? null,
    now,
    mfaVerifiedAt: session.mfaVerifiedAt ?? null,
  });
  if (reason) {
    await revokeSessions(user.id, reason, deps.clock, { onlyToken: session.token });
    if (reason === "country_change") await notify(user.id, "country_change");
    return null;
  }
  if (!statuses.has(user.status)) return null;
  const mfaPending = MFA_REQUIRED_ROLES.has(user.role) && !session.mfaVerifiedAt;
  if (mfa === "verified" ? mfaPending : !mfaPending) return null;

  if (shouldTouchLastSeen(session.lastSeenAt ?? null, now)) {
    await mongoose.connection.collection<{ _id: string }>("sessions").updateOne({ _id: session.id }, { $set: { lastSeenAt: now } });
  }
  // #41: a waiting student who has turned 18 since is let in as active on this same request.
  const status = user.status === "pending_guardian_consent" && (await activateIfAdult(user.id, now)) ? "active" : user.status;
  return { id: user.id, role: user.role, status, permissions: permissionsFor(user.role), sessionId: session.id };
}
