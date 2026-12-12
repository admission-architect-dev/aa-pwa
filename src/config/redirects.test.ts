import { describe, expect, it } from "vitest";

import nextConfig, { REDIRECTS } from "../../next.config";

describe("permanent redirects", () => {
  it("are served by next.config", async () => {
    expect(await nextConfig.redirects?.()).toEqual(REDIRECTS);
  });

  it.each([
    ["/destinations", "/study-in"],
    ["/destinations/:slug", "/study-in/:slug"],
    ["/info/terms", "/terms"],
    ["/info/privacy", "/privacy"],
  ])("%s returns 301 to %s", (source, destination) => {
    const rule = REDIRECTS.find((item) => item.source === source);
    expect(rule).toEqual({ source, destination, statusCode: 301 });
    expect(rule).not.toHaveProperty("permanent");
  });

  it("never chains: no redirect lands on another redirect's source", () => {
    const sources = REDIRECTS.map((item) => item.source.replace(/\/:\w+$/, ""));
    for (const rule of REDIRECTS) for (const source of sources) expect(rule.destination === source || rule.destination.startsWith(`${source}/`)).toBe(false);
  });
});
