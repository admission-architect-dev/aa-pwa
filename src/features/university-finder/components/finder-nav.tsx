import type { ReactNode } from "react";
import Link from "next/link";

/** The pill links under the finder's heading: the other way to search, then the student's lists. */
export function FinderNav({ children }: { children?: ReactNode }) {
  return (
    <nav aria-label="Finder" className="mt-4 flex flex-wrap gap-2 text-sm [&>a]:inline-flex [&>a]:min-h-11 [&>a]:items-center [&>a]:rounded-full [&>a]:border [&>a]:border-line [&>a]:bg-surface [&>a]:px-4 [&>a]:font-bold [&>a]:text-brand [&>a]:no-underline [&>a]:hover:border-brand">
      {children}
      <Link href="/university-finder/saved">Saved courses</Link>
      <Link href="/university-finder/shortlist">My shortlist</Link>
    </nav>
  );
}
