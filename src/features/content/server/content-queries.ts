import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { prepareDatabase } from "@/lib/access/prepare-database";
import { countryCodeSchema } from "@/lib/validation/common";
import { getServerDeps } from "@/lib/server-deps";

import { ARTICLES_CACHE_TAG, type ArticleType } from "../constants/article.constants";
import { findLiveArticle, findLiveArticles, findLiveGuidesForCountries, findSitemapArticles, type PublicArticle, type PublicArticleSummary } from "./content-reads";

/**
 * Cached reads of published content, the same for every visitor (no user data).
 * Publish and unpublish refresh them through ARTICLES_CACHE_TAG.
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

/** Most guides listed on a destination page. */
export const DESTINATION_GUIDES_LIMIT = 6;

/** A6: published guides tagged with any of these countries, for a destination page. */
export async function listGuidesForCountries(countryCodes: string[]): Promise<PublicArticleSummary[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(ARTICLES_CACHE_TAG);
  const codes = countryCodeSchema.array().max(20).parse(countryCodes);
  await prepareDatabase(getServerDeps());
  return findLiveGuidesForCountries(codes, DESTINATION_GUIDES_LIMIT);
}
