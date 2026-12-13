import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicArticle } from "../server/content-reads";

const BASE: PublicArticle = {
  type: "guide",
  slug: "plan-your-budget",
  title: "Plan your study abroad budget",
  summary: "How to work out what studying abroad will cost.",
  firstPublishedAt: "2026-12-01T00:00:00.000Z",
  publishedAt: "2026-12-10T00:00:00.000Z",
  stage: "early-planning",
  body: "Body text",
  countryTags: ["GB"],
  seoTitle: "",
  seoDescription: "",
  authorId: "haider",
  reviewedBy: "",
  faq: [],
  relatedTool: "",
  relatedDestination: "",
  useInAssistant: false,
};
let article: PublicArticle = BASE;
vi.mock("../server/content-queries", () => ({ getPublishedArticle: async () => article }));

import { absoluteUrl } from "@/lib/seo/json-ld";
import { jsonLdFaq, jsonLdNodes, visibleFaq, visibleText } from "@/lib/seo/test-helpers";

import { FOUNDER } from "../constants/founder";
import { ArticleView } from "./article-page";

const render = async () => renderToStaticMarkup(await ArticleView({ type: "guide", slug: article.slug }));

describe("A1 article page", () => {
  beforeEach(() => {
    article = BASE;
  });

  it("links the author to their profile and shows a visible Last updated date", async () => {
    const html = await render();
    expect(html).toMatch(/By <a [^>]*href="\/about#founder"[^>]*>Haider<\/a>, Co-founder &amp; CEO/);
    expect(visibleText(html)).toMatch(/Last updated\s+10 December 2026/);
    expect(html).toContain('<time dateTime="2026-12-10T00:00:00.000Z">');
    expect(visibleText(html)).toMatch(/First published\s+1 December 2026/);
  });

  it("shows Reviewed by only when set", async () => {
    expect(visibleText(await render())).not.toContain("Reviewed by");
    article = { ...BASE, reviewedBy: "A Reviewer" };
    expect(visibleText(await render())).toContain("Reviewed by A Reviewer");
  });

  it("has Article JSON-LD whose author is the Person Haider, linked to /about", async () => {
    const node = jsonLdNodes(await render()).find((item) => item["@type"] === "Article") as unknown as Record<string, unknown> & { author: Record<string, unknown> };
    expect(node.author).toMatchObject({ "@type": "Person", name: "Haider", jobTitle: "Co-founder & CEO", url: absoluteUrl("/about#founder"), description: FOUNDER.profile });
    expect(node).toMatchObject({ datePublished: BASE.firstPublishedAt, dateModified: BASE.publishedAt, mainEntityOfPage: absoluteUrl("/guides/plan-your-budget") });
  });

  it("builds the FAQPage JSON-LD from the same items as the visible FAQ", async () => {
    const faq = [
      { question: "Do I need IELTS?", answer: "Most universities ask for an English test such as IELTS." },
      { question: "Can I work while studying?", answer: "Rules differ by country; each destination page explains them." },
    ];
    article = { ...BASE, faq };
    const html = await render();
    expect(visibleFaq(html)).toEqual(faq);
    expect(jsonLdFaq(html)).toEqual(visibleFaq(html));
  });

  it("has no FAQ section or FAQPage when the article has no FAQ", async () => {
    const html = await render();
    expect(html).not.toContain("Frequently asked questions");
    expect(jsonLdNodes(html).map((node) => node["@type"])).not.toContain("FAQPage");
  });

  it("shows the related tool as a call-to-action and links the related destination", async () => {
    article = { ...BASE, relatedTool: "cost-calculator", relatedDestination: "uk" };
    const html = await render();
    expect(html).toMatch(/<a [^>]*href="\/cost-calculator"[^>]*>Estimate your costs<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/study-in\/uk"[^>]*>Read our guide to studying in the UK<\/a>/);
  });

  it.each([
    ["ielts-sample", "/ielts-sample"],
    ["assistant", "/assistant"],
    ["university-finder", "/university-finder"],
  ] as const)("links the %s tool", async (relatedTool, href) => {
    article = { ...BASE, relatedTool };
    expect(await render()).toContain(`href="${href}"`);
  });

  it("shows no next-step block when nothing is picked, or the destination isn't published", async () => {
    expect(await render()).not.toContain("Your next step");
    article = { ...BASE, relatedDestination: "atlantis" };
    expect(await render()).not.toContain("Your next step");
  });

  it("has the author box with the short profile, linking to the profile on /about", async () => {
    const html = await render();
    expect(visibleText(html)).toContain(`About the author: ${FOUNDER.nameAndTitle}`);
    expect(visibleText(html)).toContain(FOUNDER.profile);
    expect(html).toMatch(/<a [^>]*href="\/about#founder"[^>]*>More about Haider<\/a>/);
  });
});
