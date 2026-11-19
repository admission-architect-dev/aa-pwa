import Link from "next/link";

import { SITE_CONFIG } from "@/config/site";

export function BrandMark() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 font-bold no-underline">
      <span
        aria-hidden="true"
        className="grid size-8 place-items-center rounded-lg bg-brand text-sm text-on-brand"
      >
        AA
      </span>
      <span className="text-base tracking-tight">{SITE_CONFIG.name}</span>
    </Link>
  );
}
