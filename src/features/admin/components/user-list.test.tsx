import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/notifications/server/notification-center", () => ({ countUnread: vi.fn() }));
vi.mock("@/features/profiles/server/profile", () => ({ getOwnProfile: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));

import type { AdminUserRow } from "../server/admin-users";
import { ACCOUNT_STATUS_WORDS, AdminUserList, ROLE_WORDS, RoleAndStatus } from "./user-list";

const row = (index: number, over: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  name: `Test Person ${index}`,
  email: `person${index}@example.com`,
  role: "student",
  status: "active",
  createdAt: "2026-11-29T10:00:00.000Z",
  under18: false,
  parentNames: [],
  ...over,
});

describe("admin users list", () => {
  it("B16: labels under-18s and names their approved parent, on the table and the phone cards", () => {
    const html = renderToStaticMarkup(<AdminUserList users={[row(1, { name: "Young Student", under18: true, parentNames: ["Amina Parent"] }), row(2, { name: "Adult Student" })]} />);
    expect(html.match(/>Under 18</g)).toHaveLength(2);
    expect(html.match(/Parent: Amina Parent/g)).toHaveLength(2);
    const adult = html.slice(html.indexOf("Adult Student"), html.indexOf("Adult Student") + 400);
    expect(adult).not.toContain("Under 18");
    expect(adult).not.toContain("Parent:");
  });

  it("B16: the user page's role line shows the Under 18 pill only when it applies", () => {
    expect(renderToStaticMarkup(<RoleAndStatus role="student" status="active" under18 />)).toContain(">Under 18<");
    expect(renderToStaticMarkup(<RoleAndStatus role="student" status="active" />)).not.toContain("Under 18");
  });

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
