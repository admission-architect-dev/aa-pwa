import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";

import { GUIDE_STAGE_IDS, GUIDE_STAGES, type GuideStage } from "../constants/article-links";
import { ARTICLE_TYPE_PATHS, type ArticleType } from "../constants/article.constants";
import { listPublishedArticles } from "../server/content-queries";
import type { PublicArticleSummary } from "../server/content-reads";
import { prefetchFor } from "@/lib/auth/prefetch";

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
  return <ArticleCards articles={articles} />;
}

function ArticleCards({ articles, heading = "h2" }: { articles: readonly PublicArticleSummary[]; heading?: "h2" | "h3" }) {
  const Heading = heading;
  return (
    <ul className="mt-8 grid gap-6 md:grid-cols-2">
      {articles.map((article) => (
        <li key={article.slug} className="flex flex-col rounded-card border border-line bg-surface p-6">
          <Heading className="text-xl font-semibold tracking-tight">
            <Link href={`${ARTICLE_TYPE_PATHS[article.type]}/${article.slug}`} className="no-underline hover:underline">
              {article.title}
            </Link>
          </Heading>
          <p className="mt-2 grow text-ink-muted">{article.summary}</p>
          <p className="mt-4 text-sm text-ink-muted">
            <time dateTime={article.publishedAt}>{formatArticleDate(article.publishedAt)}</time>
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Published guides, or null when the database can't be reached (logged once per request). */
async function loadGuides(): Promise<PublicArticleSummary[] | null> {
  await connection();
  try {
    return await listPublishedArticles("guide");
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event: "content.list_unavailable", error: error instanceof Error ? error.message : "unknown" }));
    return null;
  }
}

export async function StageGuides({ stage }: { stage: GuideStage }) {
  const guides = await loadGuides();
  if (guides === null) return <p className="mt-6 text-ink-muted">We can&apos;t load guides right now. Please try again in a few minutes.</p>;
  const inStage = guides.filter((guide) => guide.stage === stage);
  if (inStage.length === 0) return <p className="mt-6 text-ink-muted">Guides for this stage are on the way. In the meantime, the tools above can help.</p>;
  return <ArticleCards articles={inStage} heading="h3" />;
}

/** Guides without a stage yet, so a published guide is never hidden. */
export async function UnstagedGuides() {
  const guides = await loadGuides();
  const rest = (guides ?? []).filter((guide) => guide.stage === "");
  if (rest.length === 0) return null;
  return (
    <section aria-labelledby="guides-more-title" className="border-t border-line py-12">
      <h2 id="guides-more-title" className="text-2xl font-bold tracking-tight text-brand">
        More guides
      </h2>
      <ArticleCards articles={rest} heading="h3" />
    </section>
  );
}

/** A5: /guides grouped by where the student is, each stage with the tools that help then. */
export function GuidesByStage() {
  return (
    <div className="mt-8">
      {GUIDE_STAGE_IDS.map((stage) => {
        const { title, text, tools } = GUIDE_STAGES[stage];
        const id = `guides-${stage}`;
        return (
          <section key={stage} id={stage} aria-labelledby={id} className="scroll-mt-24 border-t border-line py-12 first:border-t-0 first:pt-4">
            <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
              <div className="flex max-w-prose flex-col gap-2">
                <h2 id={id} className="text-2xl font-bold tracking-tight text-brand sm:text-[1.75rem]">
                  {title}
                </h2>
                <p className="text-ink-muted">{text}</p>
              </div>
              <ul aria-label={`Tools for ${title.toLowerCase()}`} className="flex flex-wrap gap-2.5">
                {tools.map((tool) => (
                  <li key={tool.href + tool.label}>
                    <Link href={tool.href} prefetch={prefetchFor(tool.href)} className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-4 text-sm font-semibold text-brand no-underline hover:border-brand">
                      {tool.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <Suspense fallback={<ArticleListFallback />}>
              <StageGuides stage={stage} />
            </Suspense>
          </section>
        );
      })}
      <Suspense fallback={null}>
        <UnstagedGuides />
      </Suspense>
    </div>
  );
}

export function ArticleListFallback() {
  return <p className="mt-8 text-ink-muted">Loading articles…</p>;
}
