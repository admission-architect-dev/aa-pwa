import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

import { EmptyState } from "@/components/feedback/empty-state";

import { ARTICLE_TYPE_PATHS, type ArticleType } from "../constants/article.constants";
import { listPublishedArticles } from "../server/content-queries";
import type { PublicArticleSummary } from "../server/content-reads";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function formatArticleDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

const counsellorLink = (
  <Link href="/contact" className="font-semibold text-brand-strong">
    Talk to a counsellor
  </Link>
);

/** Newest published articles of one type. Request time, so builds don't need the database. */
export async function ArticleList({ type }: { type: ArticleType }) {
  await connection();
  let articles: PublicArticleSummary[];
  try {
    articles = await listPublishedArticles(type);
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event: "content.list_unavailable", error: error instanceof Error ? error.message : "unknown" }));
    return <EmptyState title="We can't load articles right now" description="Please try again in a few minutes." action={counsellorLink} />;
  }
  if (articles.length === 0) {
    return <EmptyState title="Coming soon" description="New articles are on the way. In the meantime, a counsellor can answer your questions." action={counsellorLink} />;
  }
  return (
    <ul className="mt-8 grid gap-6 md:grid-cols-2">
      {articles.map((article) => (
        <li key={article.slug} className="flex flex-col rounded-card border border-line bg-surface p-6">
          <h2 className="text-xl font-semibold tracking-tight">
            <Link href={`${ARTICLE_TYPE_PATHS[type]}/${article.slug}`} className="no-underline hover:underline">
              {article.title}
            </Link>
          </h2>
          <p className="mt-2 grow text-ink-muted">{article.summary}</p>
          <p className="mt-4 text-sm text-ink-muted">
            <time dateTime={article.publishedAt}>{formatArticleDate(article.publishedAt)}</time>
          </p>
        </li>
      ))}
    </ul>
  );
}

export function ArticleListFallback() {
  return <p className="mt-8 text-ink-muted">Loading articles…</p>;
}
