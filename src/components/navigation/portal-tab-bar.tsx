"use client";

import { MoreHorizontal, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import clsx from "clsx";

import type { NavItem } from "@/constants/navigation";

import { PORTAL_ICONS } from "./portal-nav-icons";

const isActive = (pathname: string | null, href: string) => pathname === href || Boolean(pathname?.startsWith(`${href}/`));

/** The one tab to mark: the longest matching href, so "Docs" isn't also lit on "Forms" (/documents/forms). */
export function activeTab(pathname: string | null, tabs: readonly NavItem[]): string | null {
  const matches = tabs.filter((tab) => isActive(pathname, tab.href)).sort((a, b) => b.href.length - a.href.length);
  return matches[0]?.href ?? null;
}

type PortalTabBarProps = {
  tabs: readonly NavItem[];
  /** Every other portal link, shown in the More sheet. */
  more: readonly NavItem[];
  /** Sign out, at the bottom of the More sheet. */
  signOut: ReactNode;
  /** Accessible name of the tab bar, e.g. "Mentor". */
  label?: string;
};

/** Phone navigation (A-Phone): four tabs and a More sheet. Hidden from the large breakpoint. */
export function PortalTabBar({ tabs, more, signOut, label = "Student portal" }: PortalTabBarProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = activeTab(pathname, tabs);
  const moreActive = !current && more.some((item) => isActive(pathname, item.href));

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="lg:hidden">
      <div
        id="portal-more-sheet"
        className={clsx(
          "fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 max-h-[70dvh] overflow-y-auto rounded-t-[24px] border-t border-line bg-surface px-4 pt-4 pb-3 shadow-[0_-16px_40px_rgba(15,49,82,0.16)]",
          open ? "block" : "hidden",
        )}
      >
        <p className="px-2 pb-2 text-xs font-bold tracking-[0.1em] text-ink-muted uppercase">More</p>
        <ul className="grid grid-cols-2 gap-1">
          {more.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center rounded-control px-3 font-semibold text-brand no-underline hover:bg-canvas aria-[current=page]:bg-brand-soft"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-2 border-t border-line pt-2">{signOut}</div>
      </div>

      <nav aria-label={label} className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}>
          {tabs.map((tab) => {
            const Icon = PORTAL_ICONS[tab.href];
            const active = current === tab.href;
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  aria-current={active ? "page" : undefined}
                  className={clsx(
                    "flex min-h-[4.25rem] flex-col items-center justify-center gap-1 text-xs font-bold no-underline",
                    active ? "text-brand" : "text-ink-muted hover:text-brand",
                  )}
                >
                  {Icon ? <Icon aria-hidden="true" className="size-5" strokeWidth={active ? 2.2 : 1.8} /> : null}
                  {tab.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-expanded={open}
              aria-controls="portal-more-sheet"
              onClick={() => setOpen((value) => !value)}
              className={clsx(
                "flex min-h-[4.25rem] w-full flex-col items-center justify-center gap-1 text-xs font-bold",
                open || moreActive ? "text-brand" : "text-ink-muted hover:text-brand",
              )}
            >
              {open ? <X aria-hidden="true" className="size-5" /> : <MoreHorizontal aria-hidden="true" className="size-5" />}
              More
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}
