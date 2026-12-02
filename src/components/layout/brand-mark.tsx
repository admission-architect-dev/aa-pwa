import Image from "next/image";
import Link from "next/link";
import clsx from "clsx";

import { SITE_CONFIG } from "@/config/site";

type BrandMarkProps = {
  /** "light" on white headers; "dark" on navy (emblem sits on a white tile). */
  tone?: "light" | "dark";
  className?: string;
};

/** Logo emblem and wordmark, linking home. The wordmark stacks on two lines on phones. */
export function BrandMark({ tone = "light", className }: BrandMarkProps) {
  const dark = tone === "dark";
  return (
    <Link
      href="/"
      aria-label={`${SITE_CONFIG.name}, home`}
      className={clsx("inline-flex min-h-11 items-center gap-2.5 no-underline sm:gap-3", className)}
    >
      <span className={clsx("inline-flex shrink-0 items-center justify-center", dark && "size-9 rounded-[9px] bg-surface")}>
        <Image
          src="/images/brand/logo-emblem.png"
          alt=""
          width={161}
          height={135}
          className={dark ? "h-6 w-7 object-contain" : "h-[34px] w-10 object-contain sm:h-[37px] sm:w-11"}
        />
      </span>
      <span
        className={clsx(
          "max-w-[9.5rem] text-[0.8125rem] leading-tight font-extrabold tracking-[0.02em] uppercase sm:max-w-none sm:text-[1.0625rem]",
          dark ? "text-on-brand" : "text-brand",
        )}
      >
        The Admission Architect
      </span>
    </Link>
  );
}
