import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/documents/forms" }));
vi.mock("@/features/notifications/server/notification-center", () => ({ countUnread: vi.fn() }));
vi.mock("@/features/profiles/server/profile", () => ({ getOwnProfile: vi.fn() }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: vi.fn() }));

import { PortalTabBar } from "@/components/navigation/portal-tab-bar";
import { ADMIN_NAV, MENTOR_NAV, MENTOR_TABS, PARENT_TABS, PARTNER_NAV, PORTAL_MORE_NAV, PORTAL_NAV, PORTAL_PRIMARY_NAV, PORTAL_TABS, portalNavFor } from "@/constants/navigation";
import { initialsOf, PortalAccountView, unreadLabel } from "@/features/auth/components/portal-account";

import { ForRole } from "@/features/auth/components/portal-navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { Role } from "@/lib/permissions/roles";

import { AppShell } from "./app-shell";
import { PortalSidebarNav, PortalSidebarSkeleton, PortalTabBarSkeleton, PortalShell } from "./portal-shell";

const shellFor = (role: string) => {
  const nav = portalNavFor(role);
  return renderToStaticMarkup(
    <PortalShell
      account={<span>ACCOUNT</span>}
      sidebarNav={<PortalSidebarNav nav={nav} />}
      tabBar={<PortalTabBar tabs={nav.tabs} more={nav.phoneMore} signOut={<button type="button">Sign out light</button>} />}
      signOutDark={<button type="button">Sign out dark</button>}
    >
      <p>PAGE</p>
    </PortalShell>,
  );
};
const html = shellFor("student");
const parentHtml = shellFor("parent");
const mentorNav = portalNavFor("mentor");
const mentorHtml = renderToStaticMarkup(
  <PortalShell
    areaLabel="Mentor"
    account={<span>ACCOUNT</span>}
    sidebarNav={<PortalSidebarNav nav={mentorNav} label="Mentor" />}
    tabBar={<PortalTabBar tabs={mentorNav.tabs} more={mentorNav.phoneMore} signOut={<button type="button">Sign out light</button>} label="Mentor" />}
    signOutDark={<button type="button">Sign out dark</button>}
  >
    <p>PAGE</p>
  </PortalShell>,
);

describe("PortalShell", () => {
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

describe("mentor menu (batch 4; frontend only, pages keep requirePermission)", () => {
  it("has exactly the MENTOR_NAV pages, with Help under More", () => {
    const hrefs = new Set([...mentorNav.primary, ...mentorNav.more, ...mentorNav.tabs, ...mentorNav.phoneMore].map((item) => item.href));
    expect([...hrefs].sort()).toEqual(MENTOR_NAV.map((item) => item.href).sort());
    expect(mentorNav.more.map((item) => item.label)).toEqual(["Help"]);
    for (const item of MENTOR_NAV) expect(mentorHtml).toContain(`href="${item.href}"`);
  });

  it("never links to student or parent pages", () => {
    for (const hidden of ["/dashboard\"", "/command-center", "/documents", "/payments", "/ai-assistant", "/notifications", "/profile", "/settings", "/help\""]) {
      expect(mentorHtml).not.toContain(`href="${hidden}`);
    }
    expect(mentorHtml).not.toContain("Ask a counsellor");
  });

  it("has the Dashboard, Leads, Bookings and Students tabs, and Availability, Sessions and Help in More", () => {
    expect(mentorNav.tabs.map((tab) => tab.label)).toEqual(["Dashboard", "Leads", "Bookings", "Students"]);
    expect(mentorNav.tabs).toBe(MENTOR_TABS);
    expect(mentorNav.phoneMore.map((item) => item.label)).toEqual(["Availability", "Sessions", "Help"]);
  });

  it("names the area Mentor, in the sidebar label and the navigation landmarks", () => {
    expect(mentorHtml).toMatch(/>Mentor<\/p>/);
    expect(mentorHtml.match(/<nav aria-label="Mentor"/g)).toHaveLength(2);
    expect(html).not.toContain('aria-label="Mentor"');
  });
});

describe("partner menu (batch 5; frontend only, pages keep their own checks)", () => {
  const partnerNav = portalNavFor("partner");
  const partnerHtml = renderToStaticMarkup(
    <PortalShell
      areaLabel="Partner"
      account={<span>ACCOUNT</span>}
      sidebarNav={<PortalSidebarNav nav={partnerNav} label="Partner" />}
      tabBar={<PortalTabBar tabs={partnerNav.tabs} more={partnerNav.phoneMore} signOut={<button type="button">Sign out light</button>} label="Partner" />}
      signOutDark={<button type="button">Sign out dark</button>}
    >
      <p>PAGE</p>
    </PortalShell>,
  );

  it("has only partner pages: Dashboard, Programmes, Submissions, and Help under More", () => {
    const hrefs = new Set([...partnerNav.primary, ...partnerNav.more, ...partnerNav.tabs, ...partnerNav.phoneMore].map((item) => item.href));
    for (const href of hrefs) expect(PARTNER_NAV.some((item) => item.href === href), href).toBe(true);
    expect(partnerNav.primary.map((item) => item.label)).toEqual(["Dashboard", "Programmes", "Submissions"]);
    expect(partnerNav.more.map((item) => item.label)).toEqual(["Help"]);
    for (const hidden of ["/dashboard\"", "/mentor/", "/command-center", "/notifications", "/profile"]) expect(partnerHtml).not.toContain(`href="${hidden}`);
  });

  it("sizes the tab bar to its tabs plus More", () => {
    expect(partnerHtml).toContain("grid-template-columns:repeat(4, minmax(0, 1fr))");
    expect(html).toContain("grid-template-columns:repeat(5, minmax(0, 1fr))");
  });
});

describe("admin menu (batch 6; frontend only, pages keep their own checks)", () => {
  const adminNav = portalNavFor("admin");
  const adminHtml = renderToStaticMarkup(<PortalSidebarNav nav={adminNav} label="Admin" />);
  const sidebarHrefs = [...adminNav.primary, ...(adminNav.groups ?? []).flatMap((group) => group.items), ...adminNav.more].map((item) => item.href);

  // Spending needs settings:manage, so a normal admin doesn't see it (it would 404).
  const adminCanOpen = ADMIN_NAV.filter((item) => item.href !== "/admin/spend").map((item) => item.href).sort();

  it("puts every admin link the admin can open in the sidebar exactly once", () => {
    expect([...sidebarHrefs].sort()).toEqual(adminCanOpen);
  });

  it("shows the mockup's groups with today's labels, and Help under More", () => {
    expect(adminNav.groups?.map((group) => group.title)).toEqual(["People", "Services", "Content", "Money and system"]);
    for (const title of ["People", "Services", "Content", "Money and system"]) expect(adminHtml).toContain(`>${title}</p>`);
    expect(adminHtml).toContain('aria-labelledby="nav-group-money-and-system"');
    expect(adminNav.more.map((item) => item.label)).toEqual(["Help"]);
    expect(adminHtml).toContain(">Fees to re-check<");
  });

  it("gives phones Dashboard, Users, Leads and Support, with every other link in More", () => {
    expect(adminNav.tabs.map((tab) => tab.label)).toEqual(["Dashboard", "Users", "Leads", "Support"]);
    const phone = [...adminNav.tabs, ...adminNav.phoneMore].map((item) => item.href).sort();
    expect(phone).toEqual(adminCanOpen);
  });

  it("gives a super admin every link, Spending included", () => {
    const superNav = portalNavFor("super_admin");
    const sidebar = [...superNav.primary, ...(superNav.groups ?? []).flatMap((group) => group.items), ...superNav.more].map((item) => item.href).sort();
    const phone = [...superNav.tabs, ...superNav.phoneMore].map((item) => item.href).sort();
    expect(sidebar).toEqual(ADMIN_NAV.map((item) => item.href).sort());
    expect(phone).toEqual(ADMIN_NAV.map((item) => item.href).sort());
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
    expect(initialsOf("Test Applicant Minor (test)")).toBe("TT");
    expect(initialsOf("Sara - Ahmed")).toBe("SA");
  });

  it("for mentors, shows initials and name with no student-area links", () => {
    const view = renderToStaticMarkup(<PortalAccountView name="Sara Malik" unread={0} linked={false} />);
    expect(view).toContain(">SM</span>");
    expect(view).not.toContain("href=");
  });

  it("caps the badge at 99+ but keeps the full count for screen readers", () => {
    const view = renderToStaticMarkup(<PortalAccountView name="A Very Long Student Name That Goes On And On" unread={120} />);
    expect(view).toContain('aria-label="Notifications, 120 unread"');
    expect(view).toContain(">99+</span>");
    expect(view).toContain("truncate");
  });
});

describe("staff menus wait for the role check", () => {
  const STAFF: ReadonlySet<Role> = new Set<Role>(["admin", "super_admin"]);
  const signedInAs = (role: Role) => vi.mocked(getCurrentUser).mockResolvedValue({ id: "u1", role } as never);

  it("ForRole shows its children only to an allowed role", async () => {
    signedInAs("student");
    expect(await ForRole({ allow: STAFF, children: "Admin menu" })).toBeNull();
    signedInAs("admin");
    expect(await ForRole({ allow: STAFF, children: "Admin menu" })).toBe("Admin menu");
  });

  it("the app shell and portal shell draw no area label or menu until the gate lets them", () => {
    const hidden = () => null;
    const app = renderToStaticMarkup(
      <AppShell areaLabel="Content Studio" navItems={[{ href: "/studio", label: "Studio home" }]} gate={hidden}>
        <p>page</p>
      </AppShell>,
    );
    expect(app).not.toContain("Studio home");
    expect(app).not.toContain("Content Studio");
    expect(app).toContain("page");
    const portal = renderToStaticMarkup(
      <PortalShell areaLabel="Admin" gate={hidden} account={null} sidebarNav={null} tabBar={null} signOutDark={null}>
        <p>page</p>
      </PortalShell>,
    );
    expect(portal).not.toContain("Admin");
  });
});
