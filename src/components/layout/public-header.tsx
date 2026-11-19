import Link from "next/link";

import { PUBLIC_NAV } from "@/constants/navigation";
import { BrandMark } from "@/components/layout/brand-mark";
import { NavLink } from "@/components/navigation/nav-link";
import { buttonClassName } from "@/components/ui/button";

export function PublicHeader() {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-content flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <BrandMark />
        <div className="flex items-center gap-2">
          <Link href="/login" className={buttonClassName({ variant: "ghost" })}>
            Log in
          </Link>
          <Link href="/register" className={buttonClassName()}>
            Get started
          </Link>
        </div>
        <nav aria-label="Main" className="w-full">
          <ul className="-mx-1 flex gap-1 overflow-x-auto">
            {PUBLIC_NAV.map((item) => (
              <li key={item.href}>
                <NavLink
                  href={item.href}
                  label={item.label}
                  className="block whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium text-ink-muted no-underline hover:text-ink"
                  activeClassName="text-brand-strong"
                />
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
