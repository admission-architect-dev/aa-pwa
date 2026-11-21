/** Launch article types (decision 2026-11-21). FAQs and announcements come later. */
export const ARTICLE_TYPES = ["guide", "insight"] as const;
export type ArticleType = (typeof ARTICLE_TYPES)[number];

export const ARTICLE_TYPE_PATHS: Readonly<Record<ArticleType, string>> = { guide: "/guides", insight: "/insights" };

export const REVISION_KINDS = ["created", "saved", "published", "unpublished", "rolled_back"] as const;
export type RevisionKind = (typeof REVISION_KINDS)[number];

/** Refreshed whenever the public copy of an article changes. */
export const ARTICLES_CACHE_TAG = "articles";

export const DEFAULT_AUTHOR_NAME = "Admission Architect team";
