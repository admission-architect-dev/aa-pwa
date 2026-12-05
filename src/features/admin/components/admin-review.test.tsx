import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/admin" }));
vi.mock("../server/actions", () => ({ changeUserRole: vi.fn(), resetUserTwoStep: vi.fn(), setUserStatus: vi.fn() }));
vi.mock("@/features/profiles/server/actions", () => ({ restoreAccount: vi.fn() }));
vi.mock("@/features/notifications/server/notification-center", () => ({ countUnread: vi.fn() }));
vi.mock("@/features/profiles/server/profile", () => ({ getOwnProfile: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));
const signOut = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("@/features/auth/server/actions", () => ({ signOut }));

import { ADMIN_PAGE_PERMISSIONS, portalNavFor } from "@/constants/navigation";
import { leaveAfterSignOut, signOutAndLeave } from "@/features/auth/components/sign-out-button";

import { AuditFilters } from "./audit-filters";
import { suspendQuestion, UserActions } from "./user-actions";
import { RoleAndStatus } from "./user-list";

const allLinks = (role: string) => {
  const nav = portalNavFor(role);
  return [...nav.primary, ...nav.more, ...nav.tabs, ...nav.phoneMore, ...(nav.groups?.flatMap((group) => group.items) ?? [])].map((item) => item.href);
};

describe("admin menu", () => {
  it("hides Spending from an admin who can't open it, shows it to a super admin", () => {
    expect(ADMIN_PAGE_PERMISSIONS["/admin/spend"]).toBe("settings:manage");
    expect(allLinks("admin")).not.toContain("/admin/spend");
    expect(allLinks("super_admin")).toContain("/admin/spend");
    // Other admin links are unchanged.
    expect(allLinks("admin")).toContain("/admin/users");
  });
});

describe("audit log filters", () => {
  it("has a visible label on each filter and keeps the field names and values", () => {
    const html = renderToStaticMarkup(<AuditFilters values={{ action: "payment.", targetId: "", actorId: "abc" }} />);
    for (const [label, name] of [["Action", "action"], ["Target ID", "targetId"], ["Actor ID", "actorId"]]) {
      expect(html).toMatch(new RegExp(`<label[^>]*>${label}<input[^>]*name="${name}"`));
    }
    expect(html).toContain('value="payment."');
    expect(html).toContain('value="abc"');
    expect(html).toContain(">Filter<");
  });
});

describe("user detail", () => {
  it("shows the role in words and the same status pill as the list", () => {
    const html = renderToStaticMarkup(<RoleAndStatus role="student" status="active" />);
    expect(html).toContain("Student");
    expect(html).toContain("Active");
    expect(html).toContain("·");
  });

  it("asks before suspending, and the reason is required", () => {
    expect(suspendQuestion("Ayesha Khan")).toBe("Suspend Ayesha Khan? They won't be able to sign in.");
    const html = renderToStaticMarkup(<UserActions userId="u1" name="Ayesha Khan" status="active" role="student" canAssignRoles={false} pendingDeletion={false} />);
    expect(html).toContain("Reason (required)");
    expect(html).toMatch(/<input(?=[^>]*required)[^>]*>/);
    expect(html).toContain(">Suspend<");
    // The question only appears after Suspend is pressed.
    expect(html).not.toContain("Yes, suspend");
  });

  it("reactivating needs no confirm step", () => {
    const html = renderToStaticMarkup(<UserActions userId="u1" name="Ayesha Khan" status="suspended" role="student" canAssignRoles={false} pendingDeletion={false} />);
    expect(html).toContain(">Reactivate<");
  });
});

describe("sign out", () => {
  it("does a full page load of the log-in page, replacing the current history entry", async () => {
    const location = { replace: vi.fn() };
    await signOutAndLeave(location);
    expect(signOut).toHaveBeenCalledWith({});
    expect(location.replace).toHaveBeenCalledWith("/login");
  });

  it("only leaves after the session has ended", async () => {
    const order: string[] = [];
    signOut.mockImplementationOnce(async () => {
      order.push("signOut");
      return { ok: true };
    });
    await signOutAndLeave({ replace: () => order.push("replace") });
    expect(order).toEqual(["signOut", "replace"]);
    const location = { replace: vi.fn() };
    leaveAfterSignOut(location);
    expect(location.replace).toHaveBeenCalledOnce();
  });
});
