import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/documents/forms" }));
vi.mock("@/features/notifications/server/notification-center", () => ({ countUnread: vi.fn() }));
vi.mock("@/features/profiles/server/profile", () => ({ getOwnProfile: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));

import { PORTAL_MORE_NAV, PORTAL_NAV, PORTAL_PRIMARY_NAV, PORTAL_TABS } from "@/constants/navigation";
import { initialsOf, PortalAccountView, unreadLabel } from "@/features/auth/components/portal-account";

import { StudentShell } from "./student-shell";

const html = renderToStaticMarkup(
  <StudentShell account={<span>ACCOUNT</span>} signOutDark={<button type="button">Sign out dark</button>} signOutLight={<button type="button">Sign out light</button>}>
    <p>PAGE</p>
  </StudentShell>,
);

describe("StudentShell", () => {
  it("reaches every existing portal page from the sidebar or the More list", () => {
    const shellHrefs = new Set([...PORTAL_PRIMARY_NAV, ...PORTAL_MORE_NAV].map((item) => item.href));
    for (const item of PORTAL_NAV) expect(shellHrefs.has(item.href), item.href).toBe(true);
    for (const href of shellHrefs) expect(html).toContain(`href="${href}"`);
  });

  it("marks the current section, including its sub-pages", () => {
    expect(html).toMatch(/<a [^>]*aria-current="page"[^>]*href="\/documents"|<a [^>]*href="\/documents"[^>]*aria-current="page"/);
  });

  it("has the four phone tabs plus a More button that controls the sheet", () => {
    for (const tab of PORTAL_TABS) expect(html).toContain(`>${tab.label}</a>`);
    expect(html).toMatch(/<button type="button" aria-expanded="false" aria-controls="portal-more-sheet"[^>]*>.*More<\/button>/);
  });

  it("puts every non-tab destination in the phone More sheet", () => {
    const sheet = html.slice(html.indexOf('id="portal-more-sheet"'), html.indexOf("</div>", html.indexOf('id="portal-more-sheet"')) + 2000);
    for (const item of [...PORTAL_PRIMARY_NAV, ...PORTAL_MORE_NAV].filter((link) => !PORTAL_TABS.some((tab) => tab.href === link.href))) {
      expect(sheet).toContain(`href="${item.href}"`);
    }
  });

  it("renders the page, the account slot and both sign-out controls", () => {
    for (const text of ["PAGE", "ACCOUNT", "Sign out dark", "Sign out light", "Ask a counsellor"]) expect(html).toContain(text);
    expect(html).toContain('href="/ai-assistant/tickets/new"');
  });
});

describe("portal account", () => {
  it("says the unread count in words", () => {
    expect(unreadLabel(0)).toBe("Notifications, none unread");
    expect(unreadLabel(3)).toBe("Notifications, 3 unread");
  });

  it("makes initials from the name", () => {
    expect(initialsOf("Ayesha Khan")).toBe("AK");
    expect(initialsOf("  zara  ")).toBe("Z");
    expect(initialsOf("Muhammad Ali Raza Siddiqui")).toBe("MS");
    expect(initialsOf("")).toBe("?");
  });

  it("caps the badge at 99+ but keeps the full count for screen readers", () => {
    const view = renderToStaticMarkup(<PortalAccountView name="A Very Long Student Name That Goes On And On" unread={120} />);
    expect(view).toContain('aria-label="Notifications, 120 unread"');
    expect(view).toContain(">99+</span>");
    expect(view).toContain("truncate");
  });
});
