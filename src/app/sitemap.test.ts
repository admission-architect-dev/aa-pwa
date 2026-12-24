import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/features/content/server/content-queries", () => ({
  listSitemapArticles: async () => {
    throw new Error("querySrv ECONNREFUSED");
  },
}));

import { DESTINATIONS } from "@/features/destinations/data/destinations";
import { TAG_DEFINITIONS } from "@/features/destinations/data/tags";
import { eligibleTags } from "@/features/destinations/lib";

import sitemap from "./sitemap";

describe("sitemap", () => {
  it("lists the hub and every published destination page from the data, even when the database is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const entries = await sitemap();
    const urls = entries.map((entry) => new URL(entry.url).pathname);
    expect(urls).toContain("/study-in");
    for (const destination of DESTINATIONS) {
      expect(urls.includes(`/study-in/${destination.slug}`)).toBe(destination.published);
      if (destination.published) expect(entries.find((entry) => new URL(entry.url).pathname === `/study-in/${destination.slug}`)?.lastModified).toBe(destination.dateModified);
    }
    expect(urls).toContain("/about");
  });

  it("lists the public services page, the virtual internships page and its four courses, never the signed-in /services", async () => {
    const urls = (await sitemap()).map((entry) => new URL(entry.url).pathname);
    expect(urls).toEqual(expect.arrayContaining([
        "/study-abroad-services",
        "/ielts-sample",
        "/practice-tests",
        ...["ielts", "sat", "gre", "gmat", "ucat", "lnat"].map((exam) => `/practice-tests/${exam}`),
        "/virtual-internships-for-students",
        "/virtual-internships-for-students/artificial-intelligence",
        "/virtual-internships-for-students/data-science",
        "/virtual-internships-for-students/blockchain",
        "/virtual-internships-for-students/business-entrepreneurship",
      ]));
    expect(urls).not.toContain("/services");
    expect(urls).not.toContain("/mentorship");
  });

  it("lists only the \"best for\" pages with enough destinations, and never filtered hub views", async () => {
    const entries = await sitemap();
    const urls = entries.map((entry) => new URL(entry.url).pathname);
    const eligible = new Set(eligibleTags().map((definition) => definition.tag));
    for (const definition of TAG_DEFINITIONS) expect(urls.includes(`/study-in/best-for/${definition.tag}`)).toBe(eligible.has(definition.tag));
    expect(entries.some((entry) => entry.url.includes("?"))).toBe(false);
    expect(new Set(urls).size).toBe(urls.length);
  });
});
