import Link from "next/link";

import { PUBLIC_NAV } from "@/constants/navigation";
import { BrandMark } from "@/components/layout/brand-mark";
import { PublicNav } from "@/components/navigation/public-nav";
import { buttonClassName } from "@/components/ui/button";
import { getJoinLink } from "@/features/auth/server/join-link";

/**
 * Phones: logo and Menu (Log in and join sit inside the menu).
 * Tablets and small laptops: logo, Log in, join and Menu.
 * Wide screens (xl): logo, the five links, Log in and join in one row.
 */
export function PublicHeader() {
  const join = getJoinLink();
  return (
    <header className="relative z-30 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-content items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
        <BrandMark />
        <div className="flex items-center gap-2 xl:contents">
          <div className="hidden items-center gap-2 sm:flex xl:order-last">
            <Link href="/login" className={buttonClassName({ variant: "ghost" })}>
              Log in
            </Link>
            <Link href={join.href} className={buttonClassName()}>
              {join.label}
            </Link>
          </div>
          <PublicNav
            items={PUBLIC_NAV}
            mobileActions={
              <>
                <Link href="/login" className={buttonClassName({ variant: "secondary" })}>
                  Log in
                </Link>
                <Link href={join.href} className={buttonClassName()}>
                  {join.label}
                </Link>
              </>
            }
          />
        </div>
      </div>
    </header>
  );
}
