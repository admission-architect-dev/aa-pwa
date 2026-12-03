"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import clsx from "clsx";

type NavLinkProps = {
  href: string;
  label: string;
  className?: string;
  activeClassName?: string;
  onClick?: () => void;
  /** Optional decorative icon before the label. */
  icon?: ReactNode;
};

export function NavLink({ href, label, className, activeClassName, onClick, icon }: NavLinkProps) {
  const pathname = usePathname();
  const isActive = pathname === href || Boolean(pathname?.startsWith(`${href}/`));

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      onClick={onClick}
      className={clsx(className, isActive && activeClassName)}
    >
      {icon}
      {label}
    </Link>
  );
}
