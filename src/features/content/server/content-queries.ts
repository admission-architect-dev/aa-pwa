import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { prepareDatabase } from "@/lib/access/prepare-database";
import { getServerDeps } from "@/lib/server-deps";

import { ARTICLES_CACHE_TAG, type ArticleType } from "../constants/article.constants";
import { findLiveArticle, findLiveArticles, findSitemapArticles, type PublicArticle, type PublicArticleSummary } from "./content-reads";

/**
 * Cached reads of published content, the same for every visitor (no user data).
 * Publish, unpublish and rollback refresh them through ARTICLES_CACHE_TAG.
 */
export async function listPublishedArticles(type: ArticleType): Promise<PublicArticleSummary[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(ARTICLES_CACHE_TAG);
  await prepareDatabase(getServerDeps());
  return findLiveArticles(type);
}

export async function getPublishedArticle(type: ArticleType, slug: string): Promise<PublicArticle | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(ARTICLES_CACHE_TAG);
  await prepareDatabase(getServerDeps());
  return findLiveArticle(type, slug);
}

export async function listSitemapArticles(): Promise<{ path: string; lastModified: string }[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(ARTICLES_CACHE_TAG);
  await prepareDatabase(getServerDeps());
  return findSitemapArticles();
}
