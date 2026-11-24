/**
 * Permission keys (SRD 3.2, RBAC-01). A role grants permissions (roles.ts);
 * an ownership rule in each feature's server code decides which records they
 * cover (RBAC-02). Add a key when an action or route needs it; never check
 * role names in feature code.
 */
export const PERMISSIONS = [
  "lead:read",
  "lead:update",
  "content:manage",
  "cost-rates:manage",
  "user:read",
  "audit:read",
  "role:assign",
  // SRD 7: business rules (Super Admin).
  "settings:manage",
  // NOTIF-03: see and retry failed deliveries.
  "notification:monitor",
  // PROF-03: mark a score verified after checking the official report.
  "profile:verify-scores",
  // AUTH-10: see deletion requests and restore an account inside the grace period.
  "account:manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}
