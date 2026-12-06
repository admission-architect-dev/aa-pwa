import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/notifications/server/notification-center", () => ({ countUnread: vi.fn() }));
vi.mock("@/features/profiles/server/profile", () => ({ getOwnProfile: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));

import type { AdminUserRow } from "../server/admin-users";
import { ACCOUNT_STATUS_WORDS, AdminUserList, ROLE_WORDS } from "./user-list";

const row = (index: number, over: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  name: `Test Person ${index}`,
  email: `person${index}@example.com`,
  role: "student",
  status: "active",
  createdAt: "2026-11-29T10:00:00.000Z",
  ...over,
});

describe("admin users list", () => {
  it("writes roles and statuses in words", () => {
    expect(ROLE_WORDS.content_editor).toBe("Content editor");
    expect(ROLE_WORDS.super_admin).toBe("Super admin");
    expect(ACCOUNT_STATUS_WORDS.pending_verification).toBe("Email not verified");
    expect(ACCOUNT_STATUS_WORDS.pending_profile).toBe("Profile not finished");
    expect(ACCOUNT_STATUS_WORDS.pending_guardian_consent).toBe("Waiting for parent");
    const html = renderToStaticMarkup(<AdminUserList users={[row(1, { role: "super_admin", status: "pending_guardian_consent" })]} />);
    expect(html).toContain("Super admin");
    expect(html).toContain("Waiting for parent");
    expect(html).not.toContain("pending_guardian_consent");
    expect(html).not.toContain("super_admin");
  });

  it("shows person, joined date and an Open link to the user", () => {
    const html = renderToStaticMarkup(<AdminUserList users={[row(1)]} />);
    expect(html).toContain(">TP</span>");
    expect(html).toContain("person1@example.com");
    expect(html).toContain("29 Nov 2026");
    expect(html).toContain(`href="/admin/users/${row(1).id}"`);
    expect(html).toContain("Showing 1 person");
  });

  it("says when the list hits the 100 limit", () => {
    const many = Array.from({ length: 100 }, (_, index) => row(index));
    expect(renderToStaticMarkup(<AdminUserList users={many} />)).toContain("Showing 100 people: the newest 100; search to narrow it");
    expect(renderToStaticMarkup(<AdminUserList users={many.slice(0, 99)} />)).not.toContain("newest 100");
  });

  it("keeps the empty message", () => {
    expect(renderToStaticMarkup(<AdminUserList users={[]} />)).toContain("No accounts match.");
  });
});
