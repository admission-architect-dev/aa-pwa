import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import clsx from "clsx";

import { PUBLIC_NAV } from "@/constants/navigation";
import { BrandMark } from "@/components/layout/brand-mark";
import { PublicNav } from "@/components/navigation/public-nav";
import { buttonClassName } from "@/components/ui/button";
import { getJoinLink } from "@/features/auth/server/join-link";
import { getCurrentUser } from "@/lib/auth/current-user";
import { homePathFor } from "@/lib/auth/session-policy";

type Place = "bar" | "menu";

/** The account buttons never break onto two lines. Only here: the shared button style is unchanged. */
const accountButton = (variant?: "ghost" | "secondary") => clsx(buttonClassName({ variant }), "whitespace-nowrap");

/** Log in and join, or the space they take (the placeholder while the session check runs). */
function SignedOutButtons({ place, placeholder = false }: { place: Place; placeholder?: boolean }) {
  const join = getJoinLink();
  const logIn = accountButton(place === "bar" ? "ghost" : "secondary");
  if (placeholder) {
    // Same size as the real buttons, but invisible and out of the tab order, so nothing jumps or flashes.
    return (
      <span aria-hidden="true" className="invisible contents">
        <span className={logIn}>Log in</span>
        <span className={accountButton()}>{join.label}</span>
      </span>
    );
  }
  return (
    <>
      <Link href="/login" className={logIn}>
        Log in
      </Link>
      <Link href={join.href} className={accountButton()}>
        {join.label}
      </Link>
    </>
  );
}

/**
 * Signed in: "Go to dashboard" (the role's own home). Signed out: Log in and join.
 * Reads the same per-request session as every signed-in page. Without a session cookie that's
 * answered without the database, so signed-out visitors get their buttons straight away.
 */
export async function PublicHeaderActions({ place }: { place: Place }) {
  let home: string | null = null;
  try {
    const user = await getCurrentUser();
    home = user ? homePathFor(user.role) : null;
  } catch (error) {
    // If the session can't be read, the header falls back to the signed-out buttons.
    unstable_rethrow(error);
  }
  if (home) {
    return (
      <Link href={home} className={accountButton()}>
        Go to dashboard
      </Link>
    );
  }
  return <SignedOutButtons place={place} />;
}

function Actions({ place }: { place: Place }) {
  return (
    <Suspense fallback={<SignedOutButtons place={place} placeholder />}>
      <PublicHeaderActions place={place} />
    </Suspense>
  );
}

/**
 * Phones: logo and Menu (the account buttons sit inside the menu).
 * Tablets and small laptops: logo, account buttons and Menu.
 * Wide screens (xl): logo, the five links and the account buttons in one row.
 */
export function PublicHeader() {
  return (
    <header className="relative z-30 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-content items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
        <BrandMark />
        <div className="flex items-center gap-2 xl:contents">
          <div className="hidden items-center gap-2 sm:flex xl:order-last">
            <Actions place="bar" />
          </div>
          <PublicNav items={PUBLIC_NAV} mobileActions={<Actions place="menu" />} />
        </div>
      </div>
    </header>
  );
}
