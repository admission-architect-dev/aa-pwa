import { describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/features/content/server/content-queries", () => ({
  listSitemapArticles: async () => {
    throw new Error("querySrv ECONNREFUSED");
  },
}));

import sitemap from "./sitemap";

describe("sitemap", () => {
  it("lists the five destination pages, even when the database is down", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const urls = (await sitemap()).map((entry) => new URL(entry.url).pathname);
    for (const slug of ["uk", "usa", "canada", "australia", "europe"]) expect(urls).toContain(`/study-in/${slug}`);
    expect(urls).toContain("/about");
  });
});
