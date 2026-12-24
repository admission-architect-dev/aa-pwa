import type { Metadata } from "next";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));

const ARTICLE = {
  type: "guide" as const,
  slug: "uk-student-visa",
  title: "UK Student visa",
  summary: "How the UK Student visa works.",
  firstPublishedAt: "2026-12-01T00:00:00.000Z",
  publishedAt: "2026-12-10T00:00:00.000Z",
  body: "Body",
  countryTags: [],
  seoTitle: "",
  seoDescription: "",
  authorId: "haider",
  reviewedBy: "",
  faq: [],
  relatedTool: "",
  relatedDestination: "",
  stage: "",
  useInAssistant: false,
};
let article = ARTICLE;
vi.mock("@/features/content/server/content-queries", () => ({ getPublishedArticle: async () => article }));

import { allDestinations, eligibleTags } from "@/features/destinations/lib";
import { articleMetadata } from "@/features/content/components/article-page";
import { internshipHref } from "@/features/content/constants/services";
import { EXAM_SLUGS, examHref, PRACTICE_TESTS_PATH } from "@/features/practice-tests/exams";
import { INTERNSHIP_COURSES } from "@/features/content/constants/virtual-internships";

import { MAX_TITLE, TITLE_SUFFIX } from "./page-metadata";

/** The course pages build their metadata from the address. */
async function courseMetadata(course: string) {
  const { generateMetadata } = await import("@/app/(public)/virtual-internships-for-students/[course]/page");
  return { metadata: await generateMetadata({ params: Promise.resolve({ course }), searchParams: Promise.resolve({}) }) };
}

async function examPageMetadata(exam: string) {
  const { generateMetadata } = await import("@/app/(public)/practice-tests/[exam]/page");
  return { metadata: await generateMetadata({ params: Promise.resolve({ exam }), searchParams: Promise.resolve({}) }) };
}

/** Every public page this audit covers, with the path its canonical must point to. */
const PAGES: { path: string; load: () => Promise<{ metadata: Metadata }> }[] = [
  { path: "/", load: () => import("@/app/(public)/page") },
  { path: "/about", load: () => import("@/app/(public)/about/page") },
  { path: "/study-abroad-services", load: () => import("@/app/(public)/study-abroad-services/page") },
  { path: "/virtual-internships-for-students", load: () => import("@/app/(public)/virtual-internships-for-students/page") },
  ...INTERNSHIP_COURSES.map(({ slug }) => ({ path: internshipHref(slug), load: () => courseMetadata(slug) })),
  { path: "/guides", load: () => import("@/app/(public)/guides/page") },
  { path: "/insights", load: () => import("@/app/(public)/insights/page") },
  { path: "/cost-calculator", load: () => import("@/app/(public)/cost-calculator/page") },
  { path: "/ielts-sample", load: () => import("@/app/(public)/ielts-sample/page") },
  { path: PRACTICE_TESTS_PATH, load: () => import("@/app/(public)/practice-tests/page") },
  ...EXAM_SLUGS.map((exam) => ({ path: examHref(exam), load: () => examPageMetadata(exam) })),
  { path: "/assistant", load: () => import("@/app/(public)/assistant/page") },
  { path: "/contact", load: () => import("@/app/(public)/contact/page") },
  { path: "/terms", load: () => import("@/app/(public)/terms/page") },
  { path: "/privacy", load: () => import("@/app/(public)/privacy/page") },
  { path: "/university-finder", load: () => import("@/app/(portal)/university-finder/page") },
  { path: "/mentorship", load: () => import("@/app/(portal)/mentorship/page") },
  { path: "/study-in", load: () => import("@/app/(public)/study-in/page") },
];

function shownTitle(metadata: Metadata): string {
  const { title } = metadata;
  if (typeof title === "string") return `${title}${TITLE_SUFFIX}`;
  if (title && typeof title === "object" && "absolute" in title) return title.absolute;
  throw new Error("page has no title");
}

async function audited() {
  return Promise.all(PAGES.map(async (page) => ({ ...page, metadata: (await page.load()).metadata })));
}

describe("public page metadata", () => {
  it("gives every audited page a title of at most 60 characters and a 145 to 160 character description", async () => {
    for (const { path, metadata } of await audited()) {
      expect(shownTitle(metadata).length, path).toBeLessThanOrEqual(MAX_TITLE);
      const description = String(metadata.description);
      expect(description.length, path).toBeGreaterThanOrEqual(145);
      expect(description.length, path).toBeLessThanOrEqual(160);
    }
  });

  it("never repeats a title or description, including the destination pages", async () => {
    const pages = await audited();
    const titles = [
      ...pages.map(({ metadata }) => shownTitle(metadata)),
      ...allDestinations().map((destination) => destination.seo.title),
      ...eligibleTags().map((definition) => definition.seo.title),
    ];
    const descriptions = [
      ...pages.map(({ metadata }) => String(metadata.description)),
      ...allDestinations().map((destination) => destination.seo.description),
      ...eligibleTags().map((definition) => definition.seo.description),
    ];
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });

  it("gives every audited page a self canonical and matching Open Graph and Twitter text", async () => {
    for (const { path, metadata } of await audited()) {
      expect(metadata.alternates?.canonical, path).toBe(path);
      // The practice test pages each have their own share image.
      const ownImage = path.startsWith(PRACTICE_TESTS_PATH) ? `${path}/opengraph-image` : null;
      const og = metadata.openGraph as Record<string, unknown>;
      expect(og.url, path).toBe(path);
      expect(og.title, path).toBe(shownTitle(metadata));
      expect(og.description, path).toBe(metadata.description);
      expect(og.siteName, path).toBe("The Admission Architect");
      const twitter = metadata.twitter as Record<string, unknown>;
      expect(twitter.card, path).toBe("summary_large_image");
      expect(twitter.title, path).toBe(shownTitle(metadata));
      expect(og.images, path).toEqual([expect.objectContaining({ url: ownImage ?? "/opengraph-image", width: 1200, height: 630 })]);
      expect(twitter.images, path).toEqual([expect.objectContaining({ url: ownImage ?? "/twitter-image" })]);
    }
  });

  it("keeps signed-in pages out of search results", async () => {
    for (const { path, metadata } of await audited()) {
      const signedIn = path === "/university-finder" || path === "/mentorship";
      expect(metadata.robots ?? null, path).toEqual(signedIn ? { index: false, follow: false } : null);
    }
  });

  it("uses the brand name The Admission Architect", async () => {
    for (const { metadata } of await audited()) expect(shownTitle(metadata)).not.toMatch(/(?<!The )Admission Architect/);
  });
});

describe("article metadata", () => {
  it("adds the brand to a short title and links the canonical to the article", async () => {
    article = ARTICLE;
    const metadata = await articleMetadata("guide", ARTICLE.slug);
    expect(shownTitle(metadata)).toBe("UK Student visa | The Admission Architect");
    expect(metadata.alternates?.canonical).toBe("/guides/uk-student-visa");
    expect((metadata.openGraph as Record<string, unknown>).type).toBe("article");
  });

  it("drops the brand when it would push the title past 60 characters", async () => {
    article = { ...ARTICLE, type: "guide", seoTitle: "How to choose between a UK and an Irish master's" };
    const metadata = await articleMetadata("insight", ARTICLE.slug);
    expect(shownTitle(metadata)).toBe("How to choose between a UK and an Irish master's");
    expect(metadata.alternates?.canonical).toBe("/insights/uk-student-visa");
  });
});
