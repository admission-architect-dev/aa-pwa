import type { MetadataRoute } from "next";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

import { allDestinations, bestForHref, destinationHref, eligibleTags, HUB_PATH } from "@/features/destinations/lib";
import { internshipHref } from "@/features/content/constants/services";
import { INTERNSHIP_COURSES } from "@/features/content/constants/virtual-internships";
import { EXAM_SLUGS, examHref, PRACTICE_TESTS_PATH } from "@/features/practice-tests/exams";
import { listSitemapArticles } from "@/features/content/server/content-queries";

const PUBLIC_PATHS = [
  "/",
  "/about",
  "/study-abroad-services",
  "/virtual-internships-for-students",
  ...INTERNSHIP_COURSES.map((course) => internshipHref(course.slug)),
  "/guides",
  "/insights",
  "/cost-calculator",
  "/ielts-sample",
  PRACTICE_TESTS_PATH,
  ...EXAM_SLUGS.map(examHref),
  "/assistant",
  "/contact",
  "/terms",
  "/privacy",
];

/**
 * The destination hub, every destination page and the "best for" pages with enough destinations,
 * all from the destination data. Filtered hub views (?filter=) are never listed.
 */
function destinationPages(base: string): MetadataRoute.Sitemap {
  const destinations = allDestinations();
  const newest = destinations.map((destination) => destination.dateModified).sort().at(-1);
  return [
    { url: `${base}${HUB_PATH}`, lastModified: newest },
    ...destinations.map((destination) => ({ url: `${base}${destinationHref(destination.slug)}`, lastModified: destination.dateModified })),
    ...eligibleTags().map((definition) => ({ url: `${base}${bestForHref(definition.tag)}`, lastModified: newest })),
  ];
}

/** Public pages plus published articles. If the database is down, the static pages are still listed. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const pages: MetadataRoute.Sitemap = [
    ...PUBLIC_PATHS.map((path) => ({ url: `${base}${path === "/" ? "" : path}` })),
    ...destinationPages(base),
  ];
  try {
    const articles = await listSitemapArticles();
    return [...pages, ...articles.map((article) => ({ url: `${base}${article.path}`, lastModified: article.lastModified }))];
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ level: "error", event: "content.sitemap_unavailable", error: error instanceof Error ? error.message : "unknown" }));
    return pages;
  }
}
