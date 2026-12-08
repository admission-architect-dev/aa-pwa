import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const checks = vi.hoisted(() => ({
  costs: vi.fn<() => Promise<unknown>>(),
  sample: vi.fn<() => Promise<unknown>>(),
  guides: vi.fn<() => Promise<unknown[]>>(),
}));

vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("@/features/cost/server/cost-queries", () => ({ getCachedCostOptions: () => checks.costs() }));
vi.mock("@/features/mock-tests/server/sample-queries", () => ({ getLiveSampleForm: () => checks.sample() }));
vi.mock("../server/content-queries", () => ({ listPublishedArticles: () => checks.guides() }));

import { HomeFreeTools, HomeFreeToolsFallback } from "./home-free-tools";

const hrefs = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((match) => match[1]);
const ALL = ["/assistant", "/cost-calculator", "/ielts-sample", "/guides", "/study-in/uk"];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  checks.costs.mockResolvedValue({});
  checks.sample.mockResolvedValue({});
  checks.guides.mockResolvedValue([{}]);
});

describe("HomeFreeTools (Try it free row)", () => {
  it("shows all four tools in order when their content is live", async () => {
    expect(hrefs(renderToStaticMarkup(await HomeFreeTools()))).toEqual(ALL);
  });

  it("still shows every card when the checks fail (database unreachable)", async () => {
    const down = new Error("querySrv ECONNREFUSED");
    checks.costs.mockRejectedValue(down);
    checks.sample.mockRejectedValue(down);
    checks.guides.mockRejectedValue(down);
    expect(hrefs(renderToStaticMarkup(await HomeFreeTools()))).toEqual(ALL);
  });

  it("hides a tool only when its check confirms there is no content yet (R95)", async () => {
    checks.sample.mockResolvedValue(null);
    checks.guides.mockResolvedValue([]);
    expect(hrefs(renderToStaticMarkup(await HomeFreeTools()))).toEqual(["/assistant", "/cost-calculator", "/study-in/uk"]);
  });

  it("shows the full row while the checks load", () => {
    expect(hrefs(renderToStaticMarkup(<HomeFreeToolsFallback />))).toEqual(ALL);
  });
});
