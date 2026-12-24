"use client";

import { Menu, X } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import clsx from "clsx";

import type { PublicNavItem } from "@/constants/navigation";

import { NavLink } from "./nav-link";
import { NavMenu } from "./nav-menu";

const DESKTOP_LINK =
  "inline-flex min-h-11 items-center rounded-control px-1.5 text-[0.9375rem] font-semibold whitespace-nowrap text-neutral no-underline hover:text-brand";
const MOBILE_LINK =
  "flex min-h-12 items-center rounded-control px-3 text-base font-semibold text-brand no-underline hover:bg-canvas";
const ACTIVE = "text-brand underline decoration-accent decoration-2 underline-offset-8";

type PublicNavProps = {
  items: readonly PublicNavItem[];
  /** Log in and join buttons, repeated inside the phone menu. */
  mobileActions: ReactNode;
};

/**
 * Main public navigation. Wide screens show the links in one row. Narrower screens get a
 * labelled Menu button that opens every link plus Log in and join (QA pass 2: no link may
 * be hidden off-screen at phone width).
 */
export function PublicNav({ items, mobileActions }: PublicNavProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <nav aria-label="Main" className="contents">
      <ul className="hidden items-center gap-1 xl:flex">
        {items.map((item) => (
          <li key={item.href}>
            {item.menu ? <NavMenu item={item} className={DESKTOP_LINK} activeClassName={ACTIVE} /> : <NavLink href={item.href} label={item.label} className={DESKTOP_LINK} activeClassName={ACTIVE} />}
          </li>
        ))}
      </ul>

      <button
        type="button"
        aria-expanded={open}
        aria-controls="public-nav-panel"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 items-center gap-2 rounded-control border border-line-strong px-3.5 text-[0.9375rem] font-bold text-brand hover:bg-canvas xl:hidden"
      >
        {open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
        Menu
      </button>

      <div
        id="public-nav-panel"
        className={clsx("absolute inset-x-0 top-full z-40 border-b border-line bg-surface shadow-[0_16px_32px_rgba(15,49,82,0.12)] xl:hidden", open ? "block" : "hidden")}
      >
        <div className="mx-auto flex max-w-content flex-col gap-4 px-4 py-4 sm:px-6">
          <ul className="flex flex-col">
            {items.map((item) => (
              <li key={item.href}>
                {item.menu ? (
                  <NavMenu item={item} inline className={MOBILE_LINK} activeClassName="bg-brand-soft" onNavigate={() => setOpen(false)} />
                ) : (
                  <NavLink href={item.href} label={item.label} className={MOBILE_LINK} activeClassName="bg-brand-soft" onClick={() => setOpen(false)} />
                )}
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-2 border-t border-line pt-4 sm:hidden" onClick={() => setOpen(false)}>
            {mobileActions}
          </div>
        </div>
      </div>
    </nav>
  );
}
