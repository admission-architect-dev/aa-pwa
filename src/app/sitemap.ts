import type { MetadataRoute } from "next";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

import { DESTINATION_SLUGS, destinationHref } from "@/features/content/constants/destinations";
import { listSitemapArticles } from "@/features/content/server/content-queries";

const PUBLIC_PATHS = [
  "/",
  "/about",
  ...DESTINATION_SLUGS.map(destinationHref),
  "/guides",
  "/insights",
  "/cost-calculator",
  "/ielts-sample",
  "/assistant",
  "/contact",
  "/terms",
  "/privacy",
];

/** Public pages plus published articles. If the database is down, the static pages are still listed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const pages: MetadataRoute.Sitemap = PUBLIC_PATHS.map((path) => ({ url: `${base}${path === "/" ? "" : path}` }));
  try {
    const articles = await listSitemapArticles();
    return [...pages, ...articles.map((article) => ({ url: `${base}${article.path}`, lastModified: article.lastModified }))];
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event: "content.sitemap_unavailable", error: error instanceof Error ? error.message : "unknown" }));
    return pages;
  }
}
