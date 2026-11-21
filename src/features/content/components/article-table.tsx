import Link from "next/link";

import { EmptyState } from "@/components/feedback/empty-state";
import { buttonClassName } from "@/components/ui/button";

import { listStudioArticles } from "../server/article-admin";
import { requireContentEditor } from "./require-editor";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

/** Every article, newest change first. */
export async function ArticleTable() {
  await requireContentEditor();
  const articles = await listStudioArticles();
  if (articles.length === 0) {
    return (
      <EmptyState
        title="No articles yet"
        description="Create your first guide or insight."
        action={
          <Link href="/studio/new" className={buttonClassName()}>
            New article
          </Link>
        }
      />
    );
  }
  return (
    <ul className="mt-6 divide-y divide-line rounded-card border border-line bg-surface">
      {articles.map((article) => (
        <li key={article.id}>
          <Link href={`/studio/${article.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
            <span className="min-w-0">
              <span className="block font-semibold">{article.title}</span>
              <span className="block truncate text-sm capitalize text-ink-muted">
                {article.type} · {dateFormat.format(new Date(article.updatedAt))}
              </span>
            </span>
            <span className="flex items-center gap-2 text-xs font-semibold">
              {article.hasUnpublishedChanges ? <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-ink">Unpublished changes</span> : null}
              <span className={article.isLive ? "rounded-full bg-brand-soft px-2.5 py-0.5 text-brand-strong" : "rounded-full bg-canvas px-2.5 py-0.5 text-ink-muted"}>
                {article.isLive ? "Live" : "Draft"}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
