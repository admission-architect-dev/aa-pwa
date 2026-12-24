import { EXAM_MENU, examHref, PRACTICE_TESTS_PATH } from "@/features/practice-tests/exams";
import type { Permission } from "@/lib/permissions/permissions";
import { isRole, permissionsFor } from "@/lib/permissions/roles";

export type NavItem = {
  href: string;
  label: string;
};

/**
 * Main public navigation (redesign, Dec 2026), one row on desktop.
 * Only pages that exist today; Contact and Archie live in the footer (Archie also has his floating button).
 * "Practice tests" opens a list of the six exams.
 */
export type PublicNavItem = NavItem & { menu?: readonly (NavItem & { line?: string })[] };
export const PUBLIC_NAV: readonly PublicNavItem[] = [
  { href: "/study-in", label: "Destinations" },
  { href: "/study-abroad-services", label: "Services" },
  { href: "/virtual-internships-for-students", label: "Internships" },
  { href: "/guides", label: "Guides" },
  { href: "/cost-calculator", label: "Cost calculator" },
  { href: PRACTICE_TESTS_PATH, label: "Practice tests", menu: [...EXAM_MENU.map((exam) => ({ href: examHref(exam.slug), label: exam.name, line: exam.line })), { href: PRACTICE_TESTS_PATH, label: "All practice tests" }] },
  { href: "/about", label: "About" },
];

export type NavGroup = { title: string; items: readonly NavItem[] };

/**
 * Footer link columns (approved: Services, Resources, Company). Destinations links to the hub, not a country list.
 * Only public pages that exist; add the rest as their pages are built.
 */
export const FOOTER_NAV: readonly NavGroup[] = [
  {
    title: "Services",
    items: [
      { href: "/study-abroad-services", label: "Our services" },
      { href: "/virtual-internships-for-students", label: "Virtual internships" },
      { href: "/ielts-sample", label: "Free IELTS reading test" },
      { href: "/assistant", label: "Ask Archie" },
      { href: "/contact", label: "Book a free call" },
    ],
  },
  {
    title: "Resources",
    items: [
      { href: "/study-in", label: "Destinations" },
      { href: "/guides", label: "Guides" },
      { href: "/insights", label: "Insights" },
      { href: "/cost-calculator", label: "Cost calculator" },
    ],
  },
  {
    title: "Company",
    items: [
      { href: "/about", label: "About us" },
      { href: "/contact", label: "Contact" },
    ],
  },
];

/** Footer-only links (SRD 5.4: the policies must be easy to find from every public page). */
export const LEGAL_NAV: readonly NavItem[] = [
  { href: "/terms", label: "Terms of Use" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/privacy#cookies", label: "Cookies" },
];

export const PORTAL_NAV: readonly NavItem[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/command-center", label: "Applications" },
  { href: "/career-test", label: "Career test" },
  { href: "/university-finder", label: "University finder" },
  { href: "/mock-tests", label: "Test prep" },
  { href: "/test-prep", label: "AI tutor" },
  { href: "/speaking", label: "Speaking practice" },
  { href: "/ai-assistant", label: "Ask Archie" },
  { href: "/documents", label: "Documents" },
  { href: "/mentorship", label: "Mentorship" },
  { href: "/internships", label: "Internships" },
  { href: "/services", label: "Services" },
  { href: "/payments", label: "Payments" },
  { href: "/notifications", label: "Notifications" },
  { href: "/profile", label: "Profile" },
  { href: "/settings", label: "Settings" },
  { href: "/help", label: "Help" },
];

/**
 * Student portal navigation (redesign batch 3). Together these cover every PORTAL_NAV page.
 * Primary: the desktop sidebar's main list. More: the sidebar's smaller list and the phone "More" sheet.
 */
export const PORTAL_PRIMARY_NAV: readonly NavItem[] = [
  { href: "/dashboard", label: "Home" },
  { href: "/command-center", label: "Applications" },
  { href: "/university-finder", label: "Universities" },
  { href: "/documents", label: "Documents" },
  { href: "/mock-tests", label: "Test prep" },
  { href: "/mentorship", label: "Mentors" },
  { href: "/internships", label: "Internships" },
  { href: "/ai-assistant", label: "Ask Archie" },
];

export const PORTAL_MORE_NAV: readonly NavItem[] = [
  { href: "/career-test", label: "Career test" },
  { href: "/test-prep", label: "AI tutor" },
  { href: "/speaking", label: "Speaking practice" },
  { href: "/services", label: "Services" },
  { href: "/payments", label: "Payments" },
  { href: "/notifications", label: "Notifications" },
  { href: "/profile", label: "Profile" },
  { href: "/settings", label: "Settings" },
  { href: "/help", label: "Help" },
];

/** Phone bottom tabs (A-Phone): four links, then the More sheet. */
export const PORTAL_TABS: readonly NavItem[] = [
  { href: "/dashboard", label: "Home" },
  { href: "/command-center", label: "Apply" },
  { href: "/documents", label: "Docs" },
  { href: "/mock-tests", label: "Prep" },
];

/**
 * A parent's menu (review 2026-12-04): only what a parent uses. Menu only: every page keeps its
 * own access check (QA: parent accounts can still open student pages directly).
 */
export const PARENT_PRIMARY_NAV: readonly NavItem[] = [
  { href: "/dashboard", label: "Home" },
  { href: "/documents/forms", label: "Forms to sign" },
  { href: "/payments", label: "Payments" },
];

export const PARENT_MORE_NAV: readonly NavItem[] = [
  { href: "/notifications", label: "Notifications" },
  { href: "/help", label: "Help" },
  { href: "/profile", label: "Profile" },
  { href: "/settings", label: "Settings" },
];

/**
 * QA #38: the only portal pages a parent may open (each with the pages under it). Everything
 * else in the portal is student-only and wrapped in StudentOnly; a test keeps the two in step.
 */
export const PARENT_PAGES: readonly string[] = [...PARENT_PRIMARY_NAV, ...PARENT_MORE_NAV].map((item) => item.href);

export function parentMayOpen(pathname: string): boolean {
  return PARENT_PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}

/** A parent's phone tabs. */
export const PARENT_TABS: readonly NavItem[] = [
  { href: "/dashboard", label: "Home" },
  { href: "/documents/forms", label: "Forms" },
  { href: "/payments", label: "Payments" },
  { href: "/help", label: "Help" },
];

export type PortalNav = {
  primary: readonly NavItem[];
  /** Headed link groups under the primary list (admin sidebar). */
  groups?: readonly NavGroup[];
  more: readonly NavItem[];
  tabs: readonly NavItem[];
  phoneMore: readonly NavItem[];
};

/** A mentor's phone tabs (Mentor-Dashboard); Availability, Sessions and Help go in More. */
export const MENTOR_TABS: readonly NavItem[] = [
  { href: "/mentor/dashboard", label: "Dashboard" },
  { href: "/mentor/leads", label: "Leads" },
  { href: "/mentor/bookings", label: "Bookings" },
  { href: "/mentor/students", label: "Students" },
];

/**
 * Admin pages that need more than an Admin has (the page answers 404 otherwise), so the menu
 * leaves them out for roles without the permission. Menu only: each page still checks.
 */
export const ADMIN_PAGE_PERMISSIONS: Readonly<Record<string, Permission>> = {
  "/admin/spend": "settings:manage",
};

function canOpenAdminPage(role: string): (item: NavItem) => boolean {
  const permissions = isRole(role) ? permissionsFor(role) : new Set<Permission>();
  return (item) => {
    const needed = ADMIN_PAGE_PERMISSIONS[item.href];
    return !needed || permissions.has(needed);
  };
}

/**
 * The portal menu for a role (frontend only: every page keeps its own access check).
 * Students get the full menu; parents only Home, Forms to sign, Payments, Notifications, Help,
 * Profile and Settings; mentors only the mentor pages (MENTOR_NAV); partners only the partner
 * pages (PARTNER_NAV, without Applicants, which opens the programmes list).
 */
export function portalNavFor(role: string | null | undefined): PortalNav {
  if (role === "admin" || role === "super_admin") {
    const can = canOpenAdminPage(role);
    const primary = ADMIN_NAV.filter((item) => item.href === "/admin/dashboard");
    const more = ADMIN_NAV.filter((item) => item.href === "/admin/help");
    const groups = ADMIN_NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter(can) })).filter((group) => group.items.length > 0);
    const all = [...primary, ...groups.flatMap((group) => group.items), ...more];
    return { primary, groups, more, tabs: ADMIN_TABS, phoneMore: all.filter((item) => !ADMIN_TABS.some((tab) => tab.href === item.href)) };
  }
  if (role === "mentor") {
    const primary = MENTOR_NAV.filter((item) => item.href !== "/mentor/help");
    const more = MENTOR_NAV.filter((item) => item.href === "/mentor/help");
    return { primary, more, tabs: MENTOR_TABS, phoneMore: [...primary, ...more].filter((item) => !MENTOR_TABS.some((tab) => tab.href === item.href)) };
  }
  if (role === "partner") {
    const primary = PARTNER_NAV.filter((item) => item.href !== "/partner/help" && item.href !== "/partner/applicants");
    const more = PARTNER_NAV.filter((item) => item.href === "/partner/help");
    return { primary, more, tabs: primary, phoneMore: more };
  }
  const parent = role === "parent";
  const primary = parent ? PARENT_PRIMARY_NAV : PORTAL_PRIMARY_NAV;
  const more = parent ? PARENT_MORE_NAV : PORTAL_MORE_NAV;
  const tabs = parent ? PARENT_TABS : PORTAL_TABS;
  const phoneMore = [...primary, ...more].filter((item) => !tabs.some((tab) => tab.href === item.href));
  return { primary, more, tabs, phoneMore };
}

export const ADMIN_NAV: readonly NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/leads", label: "Leads" },
  { href: "/admin/universities", label: "Universities" },
  { href: "/admin/courses", label: "Fees to re-check" },
  { href: "/admin/question-bank", label: "Question bank" },
  { href: "/admin/knowledge-base", label: "Knowledge base" },
  { href: "/admin/content", label: "Content" },
  { href: "/admin/internships", label: "Internships" },
  { href: "/admin/bookings", label: "Bookings" },
  { href: "/admin/service-requests", label: "Service requests" },
  { href: "/admin/support", label: "Support questions" },
  { href: "/admin/client-forms", label: "Client forms" },
  { href: "/admin/payments", label: "Payments" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/spend", label: "Spending" },
  { href: "/admin/audit", label: "Audit log" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/help", label: "Help" },
];

const adminLink = (href: string): NavItem => {
  const item = ADMIN_NAV.find((entry) => entry.href === href);
  if (!item) throw new Error(`Not in ADMIN_NAV: ${href}`);
  return item;
};

/**
 * The admin sidebar's groups (Admin-Dashboard), with today's labels. Together with Dashboard and
 * Help they cover every ADMIN_NAV link once. Menu only: every page keeps its own permission check.
 */
export const ADMIN_NAV_GROUPS: readonly NavGroup[] = [
  { title: "People", items: ["/admin/users", "/admin/leads", "/admin/support"].map(adminLink) },
  { title: "Services", items: ["/admin/bookings", "/admin/service-requests", "/admin/internships", "/admin/client-forms"].map(adminLink) },
  { title: "Content", items: ["/admin/universities", "/admin/courses", "/admin/question-bank", "/admin/content", "/admin/knowledge-base"].map(adminLink) },
  { title: "Money and system", items: ["/admin/payments", "/admin/reports", "/admin/spend", "/admin/audit", "/admin/settings"].map(adminLink) },
];

/** An admin's phone tabs; everything else is in More. */
export const ADMIN_TABS: readonly NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/leads", label: "Leads" },
  { href: "/admin/support", label: "Support" },
];

export const MENTOR_NAV: readonly NavItem[] = [
  { href: "/mentor/dashboard", label: "Dashboard" },
  { href: "/mentor/leads", label: "Leads" },
  { href: "/mentor/availability", label: "Availability" },
  { href: "/mentor/bookings", label: "Bookings" },
  { href: "/mentor/sessions", label: "Sessions" },
  { href: "/mentor/students", label: "Students" },
  { href: "/mentor/help", label: "Help" },
];

export const STUDIO_NAV: readonly NavItem[] = [
  { href: "/studio", label: "Articles" },
  { href: "/studio/new", label: "New article" },
  { href: "/studio/questions", label: "Questions" },
  { href: "/studio/passages", label: "Passages and audio" },
  { href: "/studio/speaking-prompts", label: "Speaking prompts" },
  { href: "/studio/universities", label: "Universities" },
  { href: "/studio/career-test", label: "Career test" },
  { href: "/studio/help", label: "Help guides" },
  { href: "/studio/settings", label: "Settings" },
];

export const PARTNER_NAV: readonly NavItem[] = [
  { href: "/partner/dashboard", label: "Dashboard" },
  { href: "/partner/programmes", label: "Programmes" },
  { href: "/partner/applicants", label: "Applicants" },
  { href: "/partner/submissions", label: "Submissions" },
  { href: "/partner/help", label: "Help" },
];
