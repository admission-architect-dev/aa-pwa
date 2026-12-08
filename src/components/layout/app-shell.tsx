import type { ReactNode } from "react";

import type { NavItem } from "@/constants/navigation";
import { BrandMark } from "@/components/layout/brand-mark";
import { NavLink } from "@/components/navigation/nav-link";

type AppShellProps = {
  /** Accessible name for this area's navigation, e.g. "Admin". */
  areaLabel: string;
  navItems: readonly NavItem[];
  /** Account controls (e.g. sign-out), shown with the navigation. */
  actions?: ReactNode;
  /**
   * Wraps the area label and menu, e.g. to show them only once the role is confirmed
   * (SignedInArea), so other users never see a staff menu before "Page not found".
   */
  gate?: (node: ReactNode) => ReactNode;
  children: ReactNode;
};

const show = (node: ReactNode) => node;

const LINK_CLASSES =
  "block whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium text-ink-muted no-underline hover:bg-canvas hover:text-ink";
const ACTIVE_LINK_CLASSES = "bg-brand-soft text-brand-strong hover:bg-brand-soft";

/**
 * Shell for signed-in areas (student portal, admin, mentor, partner).
 * Small screens get a horizontally scrolling nav bar; large screens a sidebar.
 */
export function AppShell({ areaLabel, navItems, actions, gate = show, children }: AppShellProps) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <header className="border-b border-line bg-surface lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-4 py-4 lg:px-5 lg:py-6">
          <BrandMark />
          <div className="flex items-center gap-2 lg:hidden">
            {gate(<span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-muted">{areaLabel}</span>)}
            {actions}
          </div>
        </div>
        {gate(
          <>
            <p className="hidden px-5 pb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted lg:block">{areaLabel}</p>
            <nav aria-label={`${areaLabel} navigation`}>
              <ul className="flex gap-1 overflow-x-auto px-4 pb-3 lg:flex-col lg:px-3 lg:pb-6">
                {navItems.map((item) => (
                  <li key={item.href}>
                    <NavLink
                      href={item.href}
                      label={item.label}
                      className={LINK_CLASSES}
                      activeClassName={ACTIVE_LINK_CLASSES}
                    />
                  </li>
                ))}
              </ul>
            </nav>
          </>,
        )}
        {actions ? <div className="hidden px-3 pb-6 lg:block">{actions}</div> : null}
      </header>
      <main id="main-content" className="mx-auto w-full max-w-content px-4 py-8 sm:px-6 lg:px-10">
        {children}
      </main>
    </div>
  );
}
