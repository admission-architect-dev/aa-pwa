import type { Permission } from "./permissions";

/**
 * SRD 3.1 roles. "Guest" means not signed in, so it has no entry.
 * Super Admin is Haider and the named technical lead only (MFA mandatory, RBAC-04).
 */
export const ROLES = ["student", "parent", "mentor", "partner", "content_editor", "admin", "super_admin"] as const;

export type Role = (typeof ROLES)[number];

/**
 * Roles that can't finish signing in without an authenticator code (RBAC-04).
 * Content Editors are included because they can change the public site (decision 2026-11-21).
 * Mentors are included because they read leads and students' files (owner decision 2026-11-28, R94).
 * These roles also can't sign in with Google, which can't ask for the code.
 */
export const MFA_REQUIRED_ROLES: ReadonlySet<Role> = new Set<Role>(["admin", "super_admin", "content_editor", "mentor"]);

/**
 * What each role may do. Permissions grow here as modules are built; the
 * ownership scope ("own", "assigned students", "own organisation", "all") is
 * enforced in each feature's server code (RBAC-02).
 */
const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  student: [],
  parent: [],
  mentor: ["lead:read", "lead:update", "mentor:self", "booking:confirm"],
  partner: [],
  content_editor: ["content:manage", "mock:author", "university:manage"],
  admin: [
    "lead:read",
    "lead:update",
    "lead:assign",
    "content:manage",
    "user:read",
    "audit:read",
    "notification:monitor",
    "profile:verify-scores",
    "account:manage",
    "payment:read",
    "payment:refund",
    "booking:confirm",
    "booking:manage",
    "mock:author",
    "mock:publish",
    "mock:grade",
    "mock:monitor",
    "document:manage",
    "service:manage",
    "university:manage",
    "catalogue:import",
    "shortlist:manage",
    "application:manage",
    "internship:manage",
    "psy:unlock",
    "support:manage",
  ],
  super_admin: [
    "lead:read",
    "lead:update",
    "lead:assign",
    "content:manage",
    "cost-rates:manage",
    "user:read",
    "audit:read",
    "role:assign",
    "settings:manage",
    "notification:monitor",
    "profile:verify-scores",
    "account:manage",
    "payment:read",
    "payment:refund",
    "payment:refund-unlimited",
    "catalog:manage",
    "booking:confirm",
    "booking:manage",
    "mock:author",
    "mock:publish",
    "mock:grade",
    "mock:monitor",
    "document:manage",
    "service:manage",
    "university:manage",
    "catalogue:import",
    "shortlist:manage",
    "application:manage",
    "internship:manage",
    "certificate:revoke",
    "psy:unlock",
    "support:manage",
  ],
};

export function permissionsFor(role: Role): ReadonlySet<Permission> {
  return new Set<Permission>(ROLE_PERMISSIONS[role]);
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}
