import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/lib/permissions/roles";

const current = vi.hoisted(() => ({ role: null as Role | null }));

vi.mock("@/lib/auth/current-user", () => ({
  getCurrentUser: async () => (current.role ? { id: "u1", role: current.role } : null),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
  notFound: () => {
    throw new Error("not-found");
  },
}));

const { SessionGate } = await import("./session-gate");

const STUDENTS: ReadonlySet<Role> = new Set<Role>(["student"]);
const guardianGate = () => SessionGate({ allow: STUDENTS, redirectTo: { parent: "/dashboard" }, children: "approval page" });

describe("QA #37: /guardian for each kind of account", () => {
  beforeEach(() => {
    current.role = null;
  });

  it("shows the approval page to a student", async () => {
    current.role = "student";
    await expect(guardianGate()).resolves.toBe("approval page");
  });

  it("sends a parent to their own home instead of a 404", async () => {
    current.role = "parent";
    await expect(guardianGate()).rejects.toThrow("redirect:/dashboard");
  });

  it.each<Role>(["mentor", "partner", "admin"])("still answers 404 to a %s", async (role) => {
    current.role = role;
    await expect(guardianGate()).rejects.toThrow("not-found");
  });

  it("sends a signed-out visitor to log in", async () => {
    await expect(guardianGate()).rejects.toThrow("redirect:/login");
  });

  it("other student-only sections still answer 404 to a parent", async () => {
    current.role = "parent";
    await expect(SessionGate({ allow: STUDENTS, children: "x" })).rejects.toThrow("not-found");
  });
});
