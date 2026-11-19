"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

type NavLinkProps = {
  href: string;
  label: string;
  className?: string;
  activeClassName?: string;
};

export function NavLink({ href, label, className, activeClassName }: NavLinkProps) {
  const pathname = usePathname();
  const isActive = pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={clsx(className, isActive && activeClassName)}
    >
      {label}
    </Link>
  );
}
