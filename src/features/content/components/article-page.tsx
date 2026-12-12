import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { JsonLd } from "@/components/seo/json-ld";
import { webPageWithBreadcrumbs } from "@/lib/seo/json-ld";
import { fullTitle, MAX_TITLE, pageMetadata } from "@/lib/seo/page-metadata";

import { ARTICLE_TYPE_PATHS, type ArticleType } from "../constants/article.constants";
import { slugSchema } from "../schemas/article.schema";
import { getPublishedArticle } from "../server/content-queries";
import type { PublicArticle } from "../server/content-reads";
import { ArticleBody } from "./article-body";
import { formatArticleDate } from "./article-list";

const SECTION_LABELS: Readonly<Record<ArticleType, string>> = { guide: "Guides", insight: "Insights" };

async function findArticle(type: ArticleType, rawSlug: string): Promise<PublicArticle | null> {
  const slug = slugSchema.safeParse(rawSlug);
  return slug.success ? getPublishedArticle(type, slug.data) : null;
}

export async function articleMetadata(type: ArticleType, slug: string): Promise<Metadata> {
  let article: PublicArticle | null;
  try {
    article = await findArticle(type, slug);
  } catch (error) {
    unstable_rethrow(error);
    // A brief outage must not tell search engines to drop a live article.
    return { title: SECTION_LABELS[type] };
  }
  if (!article) notFound();
  const path = `${ARTICLE_TYPE_PATHS[type]}/${article.slug}`;
  const title = article.seoTitle || article.title;
  return pageMetadata({
    title,
    // Keep the brand suffix only when the whole title still fits in search results.
    absolute: fullTitle(title).length > MAX_TITLE,
    description: article.seoDescription || article.summary,
    path,
    type: "article",
    publishedTime: article.firstPublishedAt,
    modifiedTime: article.publishedAt,
  });
}

/** JSON-LD for the visible article. `<` is escaped so content can't close the script tag. */
function articleJsonLd(article: PublicArticle, path: string): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.summary,
    author: { "@type": "Organization", name: article.authorName },
    datePublished: article.firstPublishedAt,
    dateModified: article.publishedAt,
    mainEntityOfPage: `${base}${path}`,
  }).replace(/</g, "\\u003c");
}

export async function ArticleView({ type, slug }: { type: ArticleType; slug: string }) {
  let article: PublicArticle | null;
  try {
    article = await findArticle(type, slug);
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event: "content.article_unavailable", error: error instanceof Error ? error.message : "unknown" }));
    return (
      <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
        <EmptyState title="We can't load this article right now" description="Please try again in a few minutes." />
      </div>
    );
  }
  if (!article) notFound();
  const path = `${ARTICLE_TYPE_PATHS[type]}/${article.slug}`;
  const updated = article.publishedAt.slice(0, 10) !== article.firstPublishedAt.slice(0, 10);

  return (
    <article className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: articleJsonLd(article, path) }} />
      <JsonLd
        data={webPageWithBreadcrumbs(
          { name: article.title, description: article.summary, path, dateModified: article.publishedAt },
          [
            { name: "Home", path: "/" },
            { name: SECTION_LABELS[type], path: ARTICLE_TYPE_PATHS[type] },
            { name: article.title, path },
          ],
        )}
      />
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link href={ARTICLE_TYPE_PATHS[type]} className="font-semibold text-brand-strong">
          {SECTION_LABELS[type]}
        </Link>
      </nav>
      <header className="mt-4 max-w-prose">
        <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{article.title}</h1>
        <p className="mt-3 text-lg text-ink-muted">{article.summary}</p>
        <p className="mt-4 text-sm text-ink-muted">
          By {article.authorName} · Published <time dateTime={article.firstPublishedAt}>{formatArticleDate(article.firstPublishedAt)}</time>
          {updated ? (
            <>
              {", updated "}
              <time dateTime={article.publishedAt}>{formatArticleDate(article.publishedAt)}</time>
            </>
          ) : null}
        </p>
      </header>
      <div className="mt-10">
        <ArticleBody markdown={article.body} />
      </div>
      <aside className="mt-12 max-w-prose rounded-card border border-line bg-surface p-6">
        <h2 className="text-lg font-semibold">Questions about your own plans?</h2>
        <p className="mt-1 text-ink-muted">A counsellor replies within 24 hours.</p>
        <Link href={`/contact?utm_source=${type}`} className="mt-3 inline-block font-semibold text-brand-strong">
          Talk to a counsellor
        </Link>
        {article.useInAssistant ? (
          <Link href={`/assistant?about=${type}/${article.slug}`} className="mt-3 ml-6 inline-block font-semibold text-brand-strong">
            Ask about this
          </Link>
        ) : null}
      </aside>
    </article>
  );
}
