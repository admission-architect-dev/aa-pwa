import Link from "next/link";

import { EmptyState } from "@/components/feedback/empty-state";
import { buttonClassName } from "@/components/ui/button";

import { ASSISTANT_STATUS_LABELS } from "@/features/knowledge-base/assistant-status";
import { getServerDeps } from "@/lib/server-deps";

import { listStudioArticles } from "../server/article-admin";
import { requireContentEditor } from "./require-editor";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

/** Every article, newest change first. */
export async function ArticleTable() {
  await requireContentEditor();
  const articles = await listStudioArticles(getServerDeps().clock.now());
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
  const live = articles.filter((article) => article.assistant !== null);
  const used = live.filter((article) => article.assistant === "used").length;
  return (
    <>
    {/* QA #33: the assistant only uses checked articles; this shows a counsellor which ones. */}
    <p className="mt-6 text-sm text-ink-muted">
      {used} of {live.length} live {live.length === 1 ? "article is" : "articles are"} used by the AI assistant. To add one, a counsellor checks it, ticks &ldquo;Use in assistant&rdquo;, sets a review date and publishes.
    </p>
    <ul className="mt-3 divide-y divide-line rounded-card border border-line bg-surface">
      {articles.map((article) => (
        <li key={article.id}>
          <Link href={`/studio/${article.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
            <span className="min-w-0">
              <span className="block font-semibold">{article.title}</span>
              <span className="block truncate text-sm capitalize text-ink-muted">
                {article.type} · {dateFormat.format(new Date(article.updatedAt))}
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              {article.assistant ? (
                <span className={article.assistant === "used" ? "rounded-full bg-brand-soft px-2.5 py-0.5 text-brand-strong" : "rounded-full bg-canvas px-2.5 py-0.5 text-ink-muted"}>
                  {ASSISTANT_STATUS_LABELS[article.assistant]}
                </span>
              ) : null}
              {article.hasUnpublishedChanges ? <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-ink">Unpublished changes</span> : null}
              <span className={article.isLive ? "rounded-full bg-brand-soft px-2.5 py-0.5 text-brand-strong" : "rounded-full bg-canvas px-2.5 py-0.5 text-ink-muted"}>
                {article.isLive ? "Live" : "Draft"}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
    </>
  );
}
