import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/components/layout/public-header", () => ({ PublicHeader: () => null }));
vi.mock("@/features/knowledge-base/components/archie-launcher", () => ({ ArchieLauncher: () => null }));
vi.mock("@/features/content/components/article-list", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/content/components/article-list")>()),
  ArticleList: () => null,
  ArticleListFallback: () => null,
}));
vi.mock("@/features/content/server/content-queries", () => ({
  getPublishedArticle: async () => ({
    type: "guide",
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
  }),
}));

import PublicLayout from "@/app/(public)/layout";
import AboutPage from "@/app/(public)/about/page";
import GuidesPage from "@/app/(public)/guides/page";
import InsightsPage from "@/app/(public)/insights/page";
import { ArticleView } from "@/features/content/components/article-page";
import { HomeFaq } from "@/features/content/components/home-faq";
import { HOME_FAQ } from "@/features/content/constants/home-faq";

import { absoluteUrl, ORGANIZATION_JSON_LD, serializeJsonLd } from "./json-ld";
import { jsonLdFaq, jsonLdNodes, visibleFaq } from "./test-helpers";

const render = (node: ReactNode) => renderToStaticMarkup(node);

/** Every JSON-LD block parses as JSON and declares the schema.org context. */
function expectValidJsonLd(html: string) {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, json]) => json);
  expect(blocks.length).toBeGreaterThan(0);
  for (const json of blocks) expect(JSON.parse(json)["@context"]).toBe("https://schema.org");
}

describe("site-wide organisation JSON-LD", () => {
  it("has exactly the approved fields and no unconfirmed claims", () => {
    const { "@context": context, "@type": type, "@id": id, ...fields } = ORGANIZATION_JSON_LD;
    expect([context, type, id]).toEqual(["https://schema.org", "EducationalOrganization", "https://theadmissionarchitect.com/#organization"]);
    expect(fields).toEqual({
      name: "The Admission Architect",
      url: "https://theadmissionarchitect.com",
      logo: "https://theadmissionarchitect.com/icons/icon-512.png",
      image: "https://theadmissionarchitect.com/opengraph-image",
      email: "info@theadmissionarchitect.com",
      telephone: "+92 339 7114725",
      areaServed: [
        { "@type": "City", name: "Lahore" },
        { "@type": "Country", name: "Pakistan" },
      ],
      sameAs: [
        "https://www.instagram.com/theadmissionarchitect/",
        "https://www.linkedin.com/company/the-admission-architect/",
        "https://www.facebook.com/TheAdmissionArchitect/",
        "https://www.tiktok.com/@theadmissionarchitect",
      ],
    });
  });

  it("is on every public page through the public layout", () => {
    const html = render(<PublicLayout>page</PublicLayout>);
    expectValidJsonLd(html);
    expect(jsonLdNodes(html)).toContainEqual(JSON.parse(serializeJsonLd(ORGANIZATION_JSON_LD)));
  });

  it("escapes < so content can't close the script tag", () => {
    expect(serializeJsonLd({ text: "</script><b>" })).not.toContain("<");
  });
});

describe("home page FAQ", () => {
  it("has a FAQPage whose questions and answers match the visible FAQ exactly", () => {
    const html = render(<HomeFaq />);
    expectValidJsonLd(html);
    expect(visibleFaq(html)).toEqual(HOME_FAQ.map(({ question, answer }) => ({ question, answer })));
    expect(jsonLdFaq(html)).toEqual(visibleFaq(html));
  });
});

describe("WebPage and BreadcrumbList", () => {
  const breadcrumb = (html: string) =>
    (jsonLdNodes(html).find((node) => node["@type"] === "BreadcrumbList") as unknown as { itemListElement: { name: string; item: string }[] }).itemListElement.map(
      ({ name, item }) => [name, item],
    );
  const webPage = (html: string) => jsonLdNodes(html).find((node) => node["@type"] === "WebPage") as Record<string, unknown>;

  it("are on the about page", () => {
    const html = render(<AboutPage />);
    expectValidJsonLd(html);
    expect(webPage(html).url).toBe(absoluteUrl("/about"));
    expect(breadcrumb(html)).toEqual([
      ["Home", absoluteUrl("/")],
      ["About us", absoluteUrl("/about")],
    ]);
  });

  it("has the founder as a Person on the about page, matching the visible profile", () => {
    const person = jsonLdNodes(render(<AboutPage />)).find((node) => node["@type"] === "Person");
    expect(person).toMatchObject({
      name: "Haider",
      jobTitle: "Co-founder & CEO",
      url: absoluteUrl("/about#founder"),
      worksFor: { "@id": "https://theadmissionarchitect.com/#organization" },
    });
    expect(person?.description).toMatch(/^Haider has spent 15 years in international student recruitment/);
  });

  it.each([
    ["/guides", "Guides", GuidesPage],
    ["/insights", "Insights", InsightsPage],
  ] as const)("are on %s", (path, name, Page) => {
    const html = render(<Page />);
    expectValidJsonLd(html);
    expect(webPage(html).url).toBe(absoluteUrl(path));
    expect(breadcrumb(html)).toEqual([
      ["Home", absoluteUrl("/")],
      [name, absoluteUrl(path)],
    ]);
  });

  it("are on each article, next to the existing Article JSON-LD", async () => {
    const html = render(await ArticleView({ type: "guide", slug: "uk-student-visa" }));
    expectValidJsonLd(html);
    const types = jsonLdNodes(html).map((node) => node["@type"]);
    expect(types).toEqual(expect.arrayContaining(["Article", "WebPage", "BreadcrumbList"]));
    expect(webPage(html)).toMatchObject({ name: "UK Student visa", url: absoluteUrl("/guides/uk-student-visa"), dateModified: "2026-12-10T00:00:00.000Z" });
    expect(breadcrumb(html)).toEqual([
      ["Home", absoluteUrl("/")],
      ["Guides", absoluteUrl("/guides")],
      ["UK Student visa", absoluteUrl("/guides/uk-student-visa")],
    ]);
  });
});
