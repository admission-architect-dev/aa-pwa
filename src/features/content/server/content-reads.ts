import "server-only";

import { op } from "@/lib/db/connect";

import { type AuthorId, authorFor, type GuideStage, type RelatedTool } from "../constants/article-links";
import { ARTICLE_TYPE_PATHS, type ArticleType } from "../constants/article.constants";
import { type Article, type ArticleFaqItem, ArticleModel } from "./article.model";

const LIST_LIMIT = 100;
const SITEMAP_LIMIT = 5000;

export type PublicArticleSummary = {
  type: ArticleType;
  slug: string;
  title: string;
  summary: string;
  firstPublishedAt: string;
  publishedAt: string;
  /** "" when the article has no stage (A5). */
  stage: GuideStage | "";
};

export type PublicArticle = PublicArticleSummary & {
  body: string;
  countryTags: string[];
  seoTitle: string;
  seoDescription: string;
  authorId: AuthorId;
  reviewedBy: string;
  faq: ArticleFaqItem[];
  relatedTool: RelatedTool | "";
  relatedDestination: string;
  useInAssistant: boolean;
};

type LiveArticle = Article & { live: NonNullable<Article["live"]>; publishedAt: Date; firstPublishedAt: Date };

function isLive(article: Article): article is LiveArticle {
  return article.live !== null && article.publishedAt !== null && article.firstPublishedAt !== null;
}

function toSummary(article: LiveArticle): PublicArticleSummary {
  return {
    type: article.type,
    slug: article.slug,
    title: article.live.title,
    summary: article.live.summary,
    firstPublishedAt: article.firstPublishedAt.toISOString(),
    publishedAt: article.publishedAt.toISOString(),
    stage: article.live.stage ?? "",
  };
}

// The draft is never loaded for public reads, so it can't leak through a view.
const PUBLIC_FIELDS = { type: 1, slug: 1, live: 1, firstPublishedAt: 1, publishedAt: 1 } as const;

export async function findLiveArticles(type: ArticleType): Promise<PublicArticleSummary[]> {
  const rows = await ArticleModel.find({ type, live: op({ $ne: null }) }, PUBLIC_FIELDS).sort({ publishedAt: -1 }).limit(LIST_LIMIT).lean<Article[]>();
  return rows.filter(isLive).map(toSummary);
}

export async function findLiveArticle(type: ArticleType, slug: string): Promise<PublicArticle | null> {
  const article = await ArticleModel.findOne({ type, slug, live: op({ $ne: null }) }, PUBLIC_FIELDS).lean<Article>();
  if (!article || !isLive(article)) return null;
  return {
    ...toSummary(article),
    body: article.live.body,
    countryTags: [...article.live.countryTags],
    seoTitle: article.live.seoTitle,
    seoDescription: article.live.seoDescription,
    authorId: authorFor(article.live.authorId).id,
    reviewedBy: article.live.reviewedBy ?? "",
    faq: (article.live.faq ?? []).map((item) => ({ question: item.question, answer: item.answer })),
    relatedTool: article.live.relatedTool ?? "",
    relatedDestination: article.live.relatedDestination ?? "",
    useInAssistant: article.live.useInAssistant === true,
  };
}

/** A6: live guides tagged with any of these countries (validated ISO codes), newest first. */
export async function findLiveGuidesForCountries(countryCodes: string[], limit: number): Promise<PublicArticleSummary[]> {
  if (countryCodes.length === 0) return [];
  const rows = await ArticleModel.find({ type: "guide", "live.countryTags": op({ $in: countryCodes }), live: op({ $ne: null }) }, PUBLIC_FIELDS)
    .sort({ publishedAt: -1 })
    .limit(limit)
    .lean<Article[]>();
  return rows.filter(isLive).map(toSummary);
}

export async function findSitemapArticles(): Promise<{ path: string; lastModified: string }[]> {
  const rows = await ArticleModel.find({ live: op({ $ne: null }) }, PUBLIC_FIELDS).sort({ publishedAt: -1 }).limit(SITEMAP_LIMIT).lean<Article[]>();
  return rows.filter(isLive).map((article) => ({
    path: `${ARTICLE_TYPE_PATHS[article.type]}/${article.slug}`,
    lastModified: article.publishedAt.toISOString(),
  }));
}
