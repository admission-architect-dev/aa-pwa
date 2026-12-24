"use client";

import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import type { PublicNavItem } from "@/constants/navigation";

/**
 * A menu item that opens a list: a button and plain links, so Tab, Enter, Space and
 * Escape all work. On wide screens the list floats under the button; on phones
 * (`inline`) it opens inside the menu.
 */
export function NavMenu({ item, inline = false, className, activeClassName, onNavigate }: { item: PublicNavItem; inline?: boolean; className: string; activeClassName: string; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pathname = usePathname() ?? "";
  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);

  useEffect(() => {
    if (!open || inline) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open, inline]);

  return (
    <div
      ref={box}
      className={inline ? undefined : "relative"}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        // Closes this list only, not the phone menu around it.
        event.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(event) => {
        if (!inline && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={button} type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)} className={clsx(className, "gap-1", inline && "w-full justify-between", active && activeClassName)}>
        {item.label}
        <ChevronDown aria-hidden="true" className={clsx("size-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      <ul id={panelId} className={clsx(open ? "flex" : "hidden", "flex-col", inline ? "ml-3 border-l border-line pl-2" : "absolute top-full right-0 z-50 mt-1 w-80 rounded-card border border-line bg-surface p-2 shadow-[0_16px_32px_rgba(15,49,82,0.16)]")}>
        {item.menu?.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              aria-current={pathname === link.href ? "page" : undefined}
              onClick={() => {
                setOpen(false);
                onNavigate?.();
              }}
              className={clsx("flex min-h-11 flex-col justify-center rounded-control px-3 py-1.5 text-brand no-underline hover:bg-canvas", pathname === link.href && "bg-brand-soft")}
            >
              <span className="font-semibold">{link.label}</span>
              {link.line ? <span className="text-sm text-ink-muted">{link.line}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
