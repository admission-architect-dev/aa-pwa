import { describe, expect, it } from "vitest";

import { isPermission } from "./permissions";
import { isRole, MFA_REQUIRED_ROLES, permissionsFor, ROLES } from "./roles";

describe("roles and permissions (SRD 3.1, 3.2)", () => {
  it("has the seven SRD roles (guest = not signed in)", () => {
    expect(ROLES).toEqual(["student", "parent", "mentor", "partner", "content_editor", "admin", "super_admin"]);
    expect(isRole("guest")).toBe(false);
  });

  it("only Super Admin can assign roles (RBAC-03)", () => {
    for (const role of ROLES) expect(permissionsFor(role).has("role:assign"), role).toBe(role === "super_admin");
  });

  it("only Admin and Super Admin can assign enquiries", () => {
    for (const role of ROLES) expect(permissionsFor(role).has("lead:assign"), role).toBe(role === "admin" || role === "super_admin");
  });

  it("students, parents and partners get no staff permissions", () => {
    for (const role of ["student", "parent", "partner"] as const) expect(permissionsFor(role).size).toBe(0);
  });

  it("requires MFA for Admin, Super Admin, Content Editor and Mentor (RBAC-04; editors 2026-11-21, mentors 2026-11-28)", () => {
    expect([...MFA_REQUIRED_ROLES].sort()).toEqual(["admin", "content_editor", "mentor", "super_admin"]);
  });

  it("recognises only known permission names", () => {
    expect(isPermission("lead:read")).toBe(true);
    expect(isPermission("everything")).toBe(false);
  });
});
