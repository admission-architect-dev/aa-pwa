import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/layout/brand-mark";
import { NavLink } from "@/components/navigation/nav-link";
import { PORTAL_ICONS } from "@/components/navigation/portal-nav-icons";
import { PortalTabBar } from "@/components/navigation/portal-tab-bar";
import { PORTAL_MORE_NAV, PORTAL_PRIMARY_NAV, PORTAL_TABS } from "@/constants/navigation";

const PRIMARY_LINK =
  "flex min-h-11 items-center gap-3 rounded-control px-3 text-[0.9375rem] font-semibold text-on-brand-muted no-underline hover:bg-white/8 hover:text-white";
const MORE_LINK = "flex min-h-11 items-center rounded-control px-3 text-sm font-medium text-on-brand-muted no-underline hover:bg-white/8 hover:text-white";
const ACTIVE = "bg-white/12 text-white";

type StudentShellProps = {
  /** Bell and initials; streamed in after the session check. */
  account: ReactNode;
  /** Sign-out control for the navy sidebar. */
  signOutDark: ReactNode;
  /** Sign-out control for the phone More sheet. */
  signOutLight: ReactNode;
  children: ReactNode;
};

/**
 * Student portal frame (A-Dashboard, A-Phone): a navy sidebar from the large breakpoint,
 * and on phones a top bar plus a bottom tab bar with a More sheet. Every PORTAL_NAV page
 * is reachable from the sidebar or the More sheet.
 */
export function StudentShell({ account, signOutDark, signOutLight, children }: StudentShellProps) {
  const phoneMore = [...PORTAL_PRIMARY_NAV.filter((item) => !PORTAL_TABS.some((tab) => tab.href === item.href)), ...PORTAL_MORE_NAV];
  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[17rem_1fr]">
      <aside className="hidden bg-brand text-on-brand lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <div className="px-5 pt-6 pb-4">
          <BrandMark tone="dark" />
        </div>
        <nav aria-label="Student portal" className="flex flex-1 flex-col gap-6 px-3 pb-4">
          <ul className="flex flex-col gap-0.5">
            {PORTAL_PRIMARY_NAV.map((item) => {
              const Icon = PORTAL_ICONS[item.href];
              return (
                <li key={item.href}>
                  <NavLink
                    href={item.href}
                    label={item.label}
                    className={PRIMARY_LINK}
                    activeClassName={ACTIVE}
                    icon={Icon ? <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.8} /> : undefined}
                  />
                </li>
              );
            })}
          </ul>
          <div>
            <p className="px-3 pb-1 text-xs font-bold tracking-[0.1em] text-on-brand-muted uppercase">More</p>
            <ul className="flex flex-col">
              {PORTAL_MORE_NAV.map((item) => (
                <li key={item.href}>
                  <NavLink href={item.href} label={item.label} className={MORE_LINK} activeClassName={ACTIVE} />
                </li>
              ))}
            </ul>
          </div>
        </nav>
        <div className="mx-3 mb-3 rounded-[18px] bg-white/8 p-4">
          <p className="font-bold text-white">Need a person?</p>
          <p className="mt-1 text-sm text-on-brand-muted">Send your question to a counsellor.</p>
          <Link href="/ai-assistant/tickets/new" className="mt-3 inline-flex min-h-11 items-center rounded-control bg-accent px-4 text-sm font-bold text-brand no-underline hover:brightness-105">
            Ask a counsellor
          </Link>
        </div>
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

      <PortalTabBar tabs={PORTAL_TABS} more={phoneMore} signOut={signOutLight} />
    </div>
  );
}
