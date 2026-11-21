import { MFA_REQUIRED_ROLES, type Role } from "@/lib/permissions/roles";
import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";

/**
 * Session rules (SRD 4.1 step 4, ADM-01; decisions 2026-11-20). Pure, so the
 * timings are tested without a database.
 */

/** "Staff" for session length (decision 2026-11-20; not defined in the SRD, risk R11). */
export const STAFF_ROLES: ReadonlySet<Role> = new Set<Role>(["mentor", "content_editor", "admin", "super_admin"]);
/** Staff sessions: 8 hours from sign-in, never extended by activity. */
export const STAFF_SESSION_MS = 8 * HOUR_MS;
/** Admin console idle timeout (ADM-01): Admin and Super Admin. */
export const ADMIN_IDLE_MS = 30 * MINUTE_MS;
/** Roles under the admin idle timeout. Editors aren't, so a long article isn't lost mid-write. */
export const IDLE_LIMIT_ROLES: ReadonlySet<Role> = new Set<Role>(["admin", "super_admin"]);
/** How often "last active" is written, so busy pages don't write on every request. */
export const LAST_SEEN_WRITE_MS = MINUTE_MS;
/** RBAC-04: how long a password-only Admin session waits for its two-step code. */
export const MFA_PENDING_MS = 10 * MINUTE_MS;

export type SessionEndReason = "staff_limit" | "idle" | "country_change" | "mfa_timeout";

export type SessionFacts = {
  role: Role;
  signedInAt: Date | null;
  lastSeenAt: Date | null;
  sessionCountry: string | null;
  requestCountry: string | null;
  now: Date;
  /** RBAC-04: when the two-step code was checked; null = still waiting. Omit to skip the rule. */
  mfaVerifiedAt?: Date | null;
};

/** Why this session must end now, or null if it may continue. */
export function sessionEndReason(facts: SessionFacts): SessionEndReason | null {
  const now = facts.now.getTime();
  if (STAFF_ROLES.has(facts.role)) {
    // A staff session without a sign-in time predates these rules: end it rather than guess.
    if (!facts.signedInAt || now - facts.signedInAt.getTime() > STAFF_SESSION_MS) return "staff_limit";
  }
  if (MFA_REQUIRED_ROLES.has(facts.role) && facts.mfaVerifiedAt === null) {
    if (!facts.signedInAt || now - facts.signedInAt.getTime() > MFA_PENDING_MS) return "mfa_timeout";
  }
  if (IDLE_LIMIT_ROLES.has(facts.role)) {
    const lastSeen = facts.lastSeenAt ?? facts.signedInAt;
    if (!lastSeen || now - lastSeen.getTime() > ADMIN_IDLE_MS) return "idle";
  }
  // Implausible travel (AUTH-05, rule [TBC]): any change between two known countries ends the session.
  if (facts.sessionCountry && facts.requestCountry && facts.sessionCountry !== facts.requestCountry) return "country_change";
  return null;
}

/** Where each role lands after signing in (its own area's dashboard). */
export function homePathFor(role: Role): string {
  switch (role) {
    case "student":
    case "parent":
      return "/dashboard";
    case "mentor":
      return "/mentor/dashboard";
    case "partner":
      return "/partner/dashboard";
    case "admin":
    case "super_admin":
      return "/admin/dashboard";
    case "content_editor":
      return "/studio";
  }
}

/** Whether "last active" is stale enough to write again. */
export function shouldTouchLastSeen(lastSeenAt: Date | null, now: Date): boolean {
  return !lastSeenAt || now.getTime() - lastSeenAt.getTime() >= LAST_SEEN_WRITE_MS;
}
