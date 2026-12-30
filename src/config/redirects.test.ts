import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import nextConfig, { REDIRECTS } from "../../next.config";
import { proxy } from "../proxy";

describe("permanent redirects", () => {
  it("are served by next.config", async () => {
    expect(await nextConfig.redirects?.()).toEqual(REDIRECTS);
  });

  it.each([
    ["/destinations", "/study-in"],
    ["/destinations/:slug", "/study-in/:slug"],
    ["/info/terms", "/terms"],
    ["/info/privacy", "/privacy"],
    ["/info/mentorship", "/study-abroad-services"],
    ["/info/visa", "/guides/uk-student-visa-step-by-step"],
    ["/info/visa-support", "/guides/uk-student-visa-step-by-step"],
    ["/info/why-uk", "/study-in/uk"],
    ["/info/cost-study", "/cost-calculator"],
    ["/info/cost-calculator", "/cost-calculator"],
    ["/info/find-university", "/study-in"],
    ["/info/living-abroad", "/study-in"],
    ["/info/test-prep", "/practice-tests"],
    ["/info/student-essentials", "/guides"],
    ["/info/virtual-counselling", "/contact"],
    ["/support-bot", "/assistant"],
  ])("%s returns 301 to %s", (source, destination) => {
    const rule = REDIRECTS.find((item) => item.source === source);
    expect(rule).toEqual({ source, destination, statusCode: 301 });
    expect(rule).not.toHaveProperty("permanent");
  });

  it("leaves the old careers pages without a redirect: we have no matching page", () => {
    for (const path of ["/info/careers", "/info/job-opportunities"]) expect(REDIRECTS.map((item) => item.source)).not.toContain(path);
  });

  it("only sends the old website's addresses to pages the proxy lets through", async () => {
    for (const { destination } of REDIRECTS.filter((item) => !item.source.includes(":"))) {
      const response = await proxy(new NextRequest(`https://theadmissionarchitect.com${destination}`));
      expect(response.headers.get("location"), destination).toBeNull();
      expect(response.headers.get("x-middleware-rewrite"), destination).toBeNull();
    }
  });

  it("never chains: no redirect lands on another redirect's source", () => {
    const sources = REDIRECTS.map((item) => item.source.replace(/\/:\w+$/, ""));
    for (const rule of REDIRECTS) for (const source of sources) expect(rule.destination === source || rule.destination.startsWith(`${source}/`)).toBe(false);
  });
});
