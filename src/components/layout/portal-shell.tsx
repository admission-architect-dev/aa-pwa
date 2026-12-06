import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/layout/brand-mark";
import { NavLink } from "@/components/navigation/nav-link";
import { ArchieMark } from "@/components/brand/archie-mark";
import { PORTAL_ICONS } from "@/components/navigation/portal-nav-icons";
import type { PortalNav } from "@/constants/navigation";

const PRIMARY_LINK =
  "flex min-h-11 items-center gap-3 rounded-control px-3 text-[0.9375rem] font-semibold text-on-brand-muted no-underline hover:bg-white/8 hover:text-white";
const MORE_LINK = "flex min-h-11 items-center rounded-control px-3 text-sm font-medium text-on-brand-muted no-underline hover:bg-white/8 hover:text-white";
const GROUP_LINK = "flex min-h-11 items-center rounded-control px-3 text-[0.9375rem] font-semibold text-on-brand-muted no-underline hover:bg-white/8 hover:text-white";
const ACTIVE = "bg-white/12 text-white";

type PortalShellProps = {
  /** Small label under the logo, e.g. "Mentor". Students have none. */
  areaLabel?: string;
  /** Wraps the area label, e.g. to show it only once the role is confirmed (SignedInArea). */
  gate?: (node: ReactNode) => ReactNode;
  /** Bell and initials; streamed in after the session check. */
  account: ReactNode;
  /** The sidebar's links for this role (PortalSidebarNav), streamed in after the session check. */
  sidebarNav: ReactNode;
  /** The phone tab bar for this role (PortalTabBar), streamed in after the session check. */
  tabBar: ReactNode;
  /** Sign-out control for the navy sidebar. */
  signOutDark: ReactNode;
  children: ReactNode;
};

/** The sidebar's link lists for one role's menu (portalNavFor). */
export function PortalSidebarNav({ nav, label = "Student portal" }: { nav: PortalNav; label?: string }) {
  return (
    <nav aria-label={label} className="flex flex-1 flex-col gap-6 px-3 pb-4">
      <ul className="flex flex-col gap-0.5">
        {nav.primary.map((item) => {
          const Icon = PORTAL_ICONS[item.href];
          return (
            <li key={item.href}>
              <NavLink
                href={item.href}
                label={item.label}
                className={PRIMARY_LINK}
                activeClassName={ACTIVE}
                icon={
                  item.href === "/ai-assistant" ? (
                    <ArchieMark size={20} tone="light" className="shrink-0" />
                  ) : Icon ? (
                    <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} />
                  ) : undefined
                }
              />
            </li>
          );
        })}
      </ul>
      {nav.groups?.map((group) => {
        const id = `nav-group-${group.title.toLowerCase().replace(/\W+/g, "-")}`;
        return (
          <div key={group.title} className="-mt-2">
            <p id={id} className="px-3 pb-1 text-xs font-bold tracking-[0.1em] text-on-brand-muted uppercase">
              {group.title}
            </p>
            <ul aria-labelledby={id} className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <li key={item.href}>
                  <NavLink href={item.href} label={item.label} className={GROUP_LINK} activeClassName={ACTIVE} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <div>
        <p className="px-3 pb-1 text-xs font-bold tracking-[0.1em] text-on-brand-muted uppercase">More</p>
        <ul className="flex flex-col">
          {nav.more.map((item) => (
            <li key={item.href}>
              <NavLink href={item.href} label={item.label} className={MORE_LINK} activeClassName={ACTIVE} />
            </li>
          ))}
        </ul>
      </div>
      {nav.primary.some((item) => item.href === "/ai-assistant") ? (
        // Counsellor questions live under Ask Archie, so this card is for students only.
        <div className="mt-auto rounded-[18px] bg-white/8 p-4">
          <p className="font-bold text-white">Need a person?</p>
          <p className="mt-1 text-sm text-on-brand-muted">Send your question to a counsellor.</p>
          <Link href="/ai-assistant/tickets/new" className="mt-3 inline-flex min-h-11 items-center rounded-control bg-accent px-4 text-sm font-bold text-brand no-underline hover:brightness-105">
            Ask a counsellor
          </Link>
        </div>
      ) : null}
    </nav>
  );
}

/**
 * Portal frame for students, parents and mentors (A-Dashboard, A-Phone, Mentor-Dashboard): a navy
 * sidebar from the large breakpoint, and on phones a top bar plus a bottom tab bar with a More
 * sheet. The menu for the signed-in role (portalNavFor) is passed in, so a parent never sees
 * Applications and a mentor never sees student pages.
 */
export function PortalShell({ areaLabel, gate = (node) => node, account, sidebarNav, tabBar, signOutDark, children }: PortalShellProps) {
  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[17rem_1fr]">
      <aside className="hidden bg-brand text-on-brand lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <div className="px-5 pt-6 pb-4">
          <BrandMark tone="dark" />
          {areaLabel ? gate(<p className="mt-3 text-xs font-bold tracking-[0.1em] text-accent uppercase">{areaLabel}</p>) : null}
        </div>
        <div className="flex flex-1 flex-col">{sidebarNav}</div>
        <div className="px-3 pb-5">{signOutDark}</div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
          <div className="mx-auto flex w-full max-w-content items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:justify-end lg:px-10">
            <BrandMark className="lg:hidden" />
            {account}
          </div>
        </header>
        <main id="main-content" className="mx-auto w-full max-w-content flex-1 px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pt-8 lg:pb-12">
          {children}
        </main>
      </div>

      {tabBar}
    </div>
  );
}

/** Shown in the sidebar while the menu waits for the role: grey rows in the same layout. */
export function PortalSidebarSkeleton() {
  return (
    <div role="status" aria-label="Loading menu" className="flex flex-1 flex-col gap-6 px-3 pb-4">
      <div className="flex flex-col gap-1.5">
        {Array.from({ length: 8 }, (_, index) => (
          <span key={index} aria-hidden="true" className="h-11 animate-pulse rounded-control bg-white/10" />
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        {Array.from({ length: 4 }, (_, index) => (
          <span key={index} aria-hidden="true" className="h-9 w-3/4 animate-pulse rounded-control bg-white/8" />
        ))}
      </div>
    </div>
  );
}

/** Shown on phones while the tab bar waits for the role: the bar's frame with grey tabs. */
export function PortalTabBarSkeleton() {
  return (
    <div role="status" aria-label="Loading menu" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="grid min-h-[4.25rem] grid-cols-5 items-center gap-3 px-4">
        {Array.from({ length: 5 }, (_, index) => (
          <span key={index} aria-hidden="true" className="mx-auto h-9 w-full max-w-12 animate-pulse rounded-control bg-line" />
        ))}
      </div>
    </div>
  );
}
