import Link from "next/link";
import type { ReactNode } from "react";

import { authorFor } from "../constants/article-links";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function formatArticleDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

type BylineProps = {
  authorId?: string;
  /** ISO date or date and time the content last changed. */
  updatedAt: string;
  /** Follows the date on the same line, e.g. when the article was first published. */
  afterDate?: ReactNode;
  /** Extra lines under the date. */
  children?: ReactNode;
};

/** Who wrote the page and when it last changed: guides, insights and destination pages. */
export function Byline({ authorId, updatedAt, afterDate, children }: BylineProps) {
  const author = authorFor(authorId);
  return (
    <div className="flex flex-col gap-1 border-l-2 border-accent pl-4 text-sm text-ink-muted">
      <p>
        By{" "}
        <Link href={author.profilePath} rel="author" className="font-semibold text-brand-strong underline-offset-2 hover:underline">
          {author.name}
        </Link>
        , {author.jobTitle}
      </p>
      <p>
        Last updated <time dateTime={updatedAt}>{formatArticleDate(updatedAt)}</time>
        {afterDate}
      </p>
      {children}
    </div>
  );
}
