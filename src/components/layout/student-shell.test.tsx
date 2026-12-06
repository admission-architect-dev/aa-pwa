import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/documents/forms" }));
vi.mock("@/features/notifications/server/notification-center", () => ({ countUnread: vi.fn() }));
vi.mock("@/features/profiles/server/profile", () => ({ getOwnProfile: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));

import { PortalTabBar } from "@/components/navigation/portal-tab-bar";
import { PARENT_TABS, PORTAL_MORE_NAV, PORTAL_NAV, PORTAL_PRIMARY_NAV, PORTAL_TABS, portalNavFor } from "@/constants/navigation";
import { initialsOf, PortalAccountView, unreadLabel } from "@/features/auth/components/portal-account";

import { PortalSidebarNav, PortalSidebarSkeleton, PortalTabBarSkeleton, StudentShell } from "./student-shell";

const shellFor = (role: string) => {
  const nav = portalNavFor(role);
  return renderToStaticMarkup(
    <StudentShell
      account={<span>ACCOUNT</span>}
      sidebarNav={<PortalSidebarNav nav={nav} />}
      tabBar={<PortalTabBar tabs={nav.tabs} more={nav.phoneMore} signOut={<button type="button">Sign out light</button>} />}
      signOutDark={<button type="button">Sign out dark</button>}
    >
      <p>PAGE</p>
    </StudentShell>,
  );
};
const html = shellFor("student");
const parentHtml = shellFor("parent");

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

describe("role-aware portal menu (frontend only; pages keep their own checks)", () => {
  it("a student's menu still has Applications, in the sidebar and as the Apply tab", () => {
    expect(html).toContain('href="/command-center"');
    expect(html).toContain(">Apply</a>");
  });

  it("a parent's menu has no /command-center link anywhere", () => {
    expect(parentHtml).not.toContain('href="/command-center"');
    expect(portalNavFor("parent").primary.some((item) => item.href === "/command-center")).toBe(false);
    expect(portalNavFor("parent").phoneMore.some((item) => item.href === "/command-center")).toBe(false);
  });

  it("a parent's menu is only Home, Forms to sign, Payments, Notifications, Help, Profile and Settings (review 2026-12-04)", () => {
    const parent = portalNavFor("parent");
    const hrefs = new Set([...parent.primary, ...parent.more, ...parent.tabs, ...parent.phoneMore].map((item) => item.href));
    expect([...hrefs].sort()).toEqual(["/dashboard", "/documents/forms", "/help", "/notifications", "/payments", "/profile", "/settings"].sort());
    for (const hidden of ["/university-finder", "/documents\"", "/mock-tests", "/mentorship", "/internships", "/ai-assistant", "/career-test", "/test-prep", "/speaking", "/services"]) {
      expect(parentHtml).not.toContain(`href="${hidden}`);
    }
  });

  it("a parent's phone tabs are Home, Forms, Payments and Help", () => {
    expect(portalNavFor("parent").tabs.map((tab) => tab.label)).toEqual(["Home", "Forms", "Payments", "Help"]);
    for (const tab of PARENT_TABS) expect(parentHtml).toContain(`>${tab.label}</a>`);
  });

  it("on Forms, the Forms tab is marked current", () => {
    const current = parentHtml.match(/<a [^>]*aria-current="page"[^>]*>(?:(?!<\/a>).)*<\/a>/g)?.filter((link) => /Forms/.test(link)) ?? [];
    expect(current.length).toBeGreaterThanOrEqual(1);
  });

  it("shows grey placeholder rows while the menu waits for the role", () => {
    const skeletons = renderToStaticMarkup(
      <>
        <PortalSidebarSkeleton />
        <PortalTabBarSkeleton />
      </>,
    );
    expect(skeletons.match(/role="status" aria-label="Loading menu"/g)).toHaveLength(2);
    expect(skeletons.match(/animate-pulse/g)!.length).toBeGreaterThanOrEqual(12);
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
