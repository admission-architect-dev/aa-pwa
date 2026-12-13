import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { JsonLd } from "@/components/seo/json-ld";
import { buttonClassName } from "@/components/ui/button";
import { SITE_CONFIG } from "@/config/site";
import { destinationHref, getDestination } from "@/features/destinations/lib";
import { absoluteUrl, breadcrumbJsonLd, faqPageJsonLd, ORGANIZATION_ID, personJsonLd, webPageJsonLd } from "@/lib/seo/json-ld";
import { fullTitle, MAX_TITLE, pageMetadata, SHARE_IMAGE } from "@/lib/seo/page-metadata";

import { authorFor, RELATED_TOOLS } from "../constants/article-links";
import { ARTICLE_TYPE_PATHS, type ArticleType } from "../constants/article.constants";
import { slugSchema } from "../schemas/article.schema";
import { getPublishedArticle } from "../server/content-queries";
import type { PublicArticle } from "../server/content-reads";
import { ArticleBody } from "./article-body";
import { formatArticleDate } from "./article-list";
import { prefetchFor } from "@/lib/auth/prefetch";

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

/** The published destination an article links to, or null (none chosen, or not live yet). */
function relatedDestination(article: PublicArticle) {
  return article.relatedDestination ? getDestination(article.relatedDestination) : null;
}

/** Article, author, breadcrumbs and (when the page shows one) FAQ: all built from what the page visibly shows. */
export function articleJsonLd(type: ArticleType, article: PublicArticle) {
  const path = `${ARTICLE_TYPE_PATHS[type]}/${article.slug}`;
  const author = authorFor(article.authorId);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: article.title,
        description: article.summary,
        image: `${SITE_CONFIG.url}${SHARE_IMAGE.url}`,
        author: personJsonLd({ name: author.name, jobTitle: author.jobTitle, description: author.profile, profilePath: author.profilePath }),
        publisher: { "@type": "Organization", "@id": ORGANIZATION_ID, name: SITE_CONFIG.name },
        datePublished: article.firstPublishedAt,
        dateModified: article.publishedAt,
        mainEntityOfPage: absoluteUrl(path),
      },
      webPageJsonLd({ name: article.title, description: article.summary, path, dateModified: article.publishedAt }),
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: SECTION_LABELS[type], path: ARTICLE_TYPE_PATHS[type] },
        { name: article.title, path },
      ]),
      ...(article.faq.length > 0 ? [faqPageJsonLd(article.faq)] : []),
    ],
  };
}

function ArticleByline({ article }: { article: PublicArticle }) {
  const author = authorFor(article.authorId);
  const updated = article.publishedAt.slice(0, 10) !== article.firstPublishedAt.slice(0, 10);
  return (
    <div className="mt-5 flex flex-col gap-1 border-l-2 border-accent pl-4 text-sm text-ink-muted">
      <p>
        By{" "}
        <Link href={author.profilePath} rel="author" className="font-semibold text-brand-strong underline-offset-2 hover:underline">
          {author.name}
        </Link>
        , {author.jobTitle}
      </p>
      <p>
        Last updated <time dateTime={article.publishedAt}>{formatArticleDate(article.publishedAt)}</time>
        {updated ? (
          <>
            {". First published "}
            <time dateTime={article.firstPublishedAt}>{formatArticleDate(article.firstPublishedAt)}</time>
          </>
        ) : null}
      </p>
      {article.reviewedBy ? <p>Reviewed by {article.reviewedBy}</p> : null}
    </div>
  );
}

/** The visible FAQ. The FAQPage JSON-LD is built from the same `faq` items. */
export function ArticleFaq({ faq }: { faq: PublicArticle["faq"] }) {
  if (faq.length === 0) return null;
  return (
    <section aria-labelledby="article-faq-title" className="mt-12 max-w-prose">
      <h2 id="article-faq-title" className="text-2xl font-bold tracking-tight">
        Frequently asked questions
      </h2>
      <dl className="mt-5 flex flex-col divide-y divide-line border-y border-line">
        {faq.map((item) => (
          <div key={item.question} className="py-4">
            <dt className="font-semibold text-ink" data-faq-question="true">
              {item.question}
            </dt>
            <dd className="mt-1.5 leading-relaxed text-ink-muted" data-faq-answer="true">
              {item.answer}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function RelatedNextSteps({ article }: { article: PublicArticle }) {
  const tool = article.relatedTool ? RELATED_TOOLS[article.relatedTool] : null;
  const destination = relatedDestination(article);
  if (!tool && !destination) return null;
  return (
    <section aria-labelledby="article-next-title" className="mt-12 max-w-prose rounded-card bg-brand p-6 text-white sm:p-8">
      <h2 id="article-next-title" className="text-xl font-bold">
        Your next step
      </h2>
      {tool ? (
        <div className="mt-3 flex flex-col items-start gap-4">
          <p className="text-on-brand-muted">{tool.text}</p>
          <Link href={tool.href} prefetch={prefetchFor(tool.href)} className={buttonClassName({ variant: "gold" })}>
            {tool.cta}
          </Link>
        </div>
      ) : null}
      {destination ? (
        <p className={tool ? "mt-5 border-t border-white/20 pt-4" : "mt-3"}>
          <Link href={destinationHref(destination.slug)} className="font-semibold text-white underline underline-offset-4">
            Read our guide to studying in {destination.name}
          </Link>
        </p>
      ) : null}
    </section>
  );
}

/** The author's short profile under the article, linking to their profile on /about. */
export function AuthorBox({ authorId }: { authorId: PublicArticle["authorId"] }) {
  const author = authorFor(authorId);
  return (
    <aside aria-labelledby="article-author-title" className="mt-12 max-w-prose border-t border-line pt-8">
      <h2 id="article-author-title" className="text-lg font-bold text-brand">
        About the author: {author.nameAndTitle}
      </h2>
      <p className="mt-2 leading-relaxed text-ink-muted">{author.profile}</p>
      <Link href={author.profilePath} className="mt-3 inline-block font-semibold text-brand-strong">
        More about {author.name}
      </Link>
    </aside>
  );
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

  return (
    <article className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <JsonLd data={articleJsonLd(type, article)} />
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link href={ARTICLE_TYPE_PATHS[type]} className="font-semibold text-brand-strong">
          {SECTION_LABELS[type]}
        </Link>
      </nav>
      <header className="mt-4 max-w-prose">
        <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{article.title}</h1>
        <p className="mt-3 text-lg text-ink-muted">{article.summary}</p>
        <ArticleByline article={article} />
      </header>
      <div className="mt-10">
        <ArticleBody markdown={article.body} />
      </div>
      <ArticleFaq faq={article.faq} />
      <RelatedNextSteps article={article} />
      <AuthorBox authorId={article.authorId} />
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
