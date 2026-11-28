import Link from "next/link";

import { PUBLIC_NAV } from "@/constants/navigation";
import { BrandMark } from "@/components/layout/brand-mark";
import { PublicNav } from "@/components/navigation/public-nav";
import { buttonClassName } from "@/components/ui/button";
import { getJoinLink } from "@/features/auth/server/join-link";

export function PublicHeader() {
  const join = getJoinLink();
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-content flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <BrandMark />
        <div className="flex items-center gap-2">
          <Link href="/login" className={buttonClassName({ variant: "ghost" })}>
            Log in
          </Link>
          <Link href={join.href} className={buttonClassName()}>
            {join.label}
          </Link>
        </div>
        <PublicNav items={PUBLIC_NAV} />
      </div>
    </header>
  );
}
