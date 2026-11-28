"use client";

import { Menu, X } from "lucide-react";
import { useState } from "react";
import clsx from "clsx";

import type { NavItem } from "@/constants/navigation";

import { NavLink } from "./nav-link";

const LINK_CLASS = "block whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium text-ink-muted no-underline hover:text-ink sm:py-1.5";

/**
 * Main public navigation. Phones get a labelled Menu button listing every destination
 * (QA pass 2: a sideways-scrolling row hid three of the seven links at 337px).
 * From the small breakpoint the links wrap instead of scrolling.
 */
export function PublicNav({ items }: { items: readonly NavItem[] }) {
  const [open, setOpen] = useState(false);
  return (
    <nav aria-label="Main" className="w-full">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="public-nav-links"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold text-ink hover:bg-canvas sm:hidden"
      >
        {open ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
        Menu
      </button>
      <ul id="public-nav-links" className={clsx("-mx-1 mt-1 flex-col gap-0.5 sm:mt-0 sm:flex sm:flex-row sm:flex-wrap sm:gap-1", open ? "flex" : "hidden")}>
        {items.map((item) => (
          <li key={item.href}>
            <NavLink href={item.href} label={item.label} className={LINK_CLASS} activeClassName="text-brand-strong" onClick={() => setOpen(false)} />
          </li>
        ))}
      </ul>
    </nav>
  );
}
