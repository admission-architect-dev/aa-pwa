import { afterEach, describe, expect, it, vi } from "vitest";

import robots from "@/app/robots";

import { searchVisibilityHeaders } from "./search-visibility";

describe("R69: staging stays out of search results", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sends noindex on staging", () => {
    expect(searchVisibilityHeaders("staging")).toEqual([{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }]);
    expect(searchVisibilityHeaders(" Staging ")).toHaveLength(1);
  });

  it("sends nothing on production or locally, so the live site can be indexed", () => {
    for (const appEnv of ["production", "development", "test", undefined]) expect(searchVisibilityHeaders(appEnv)).toEqual([]);
  });

  it("doesn't advertise a sitemap on staging, and doesn't block crawlers from seeing noindex", () => {
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("APP_URL", "https://staging.example.test");
    const result = robots();
    expect(result.sitemap).toBeUndefined();
    expect(result.rules).toEqual({ userAgent: "*", allow: "/" });
  });

  it("is wired into the site's response headers", async () => {
    const { default: config } = await import("../../next.config");
    const names = async () => (await config.headers!()).flatMap((rule) => rule.headers.map((header) => header.key));
    vi.stubEnv("APP_ENV", "staging");
    expect(await names()).toContain("X-Robots-Tag");
    vi.stubEnv("APP_ENV", "production");
    expect(await names()).not.toContain("X-Robots-Tag");
  });

  it("keeps the normal rules and sitemap on production", () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("APP_URL", "https://example.test");
    const result = robots();
    expect(result.sitemap).toBe("https://example.test/sitemap.xml");
    expect(JSON.stringify(result.rules)).toContain("/admin/");
  });
});
