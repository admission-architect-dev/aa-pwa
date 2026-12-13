import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicArticleSummary } from "../server/content-reads";

vi.mock("next/server", () => ({ connection: async () => undefined }));
let guides: PublicArticleSummary[] | Error = [];
vi.mock("../server/content-queries", () => ({
  listPublishedArticles: async () => {
    if (guides instanceof Error) throw guides;
    return guides;
  },
}));

import { visibleText } from "@/lib/seo/test-helpers";

import { GUIDE_STAGES, RELATED_TOOLS } from "../constants/article-links";
import { GuidesByStage, StageGuides, UnstagedGuides } from "./article-list";

const guide = (slug: string, stage: PublicArticleSummary["stage"]): PublicArticleSummary => ({
  type: "guide",
  slug,
  title: `Guide ${slug}`,
  summary: "Summary",
  firstPublishedAt: "2026-12-01T00:00:00.000Z",
  publishedAt: "2026-12-01T00:00:00.000Z",
  stage,
});
const render = async (node: Promise<ReactElement | null>) => renderToStaticMarkup((await node) ?? <></>);

describe("A5 guides grouped by student stage", () => {
  beforeEach(() => {
    guides = [guide("pick-a-country", "early-planning"), guide("ielts-tips", "shortlisting-tests"), guide("show-funds", "applications-funding"), guide("misc", "")];
  });

  it("shows the three stages in order, each linking its tools", () => {
    const html = renderToStaticMarkup(<GuidesByStage />);
    const headings = [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map(([, text]) => text);
    expect(headings).toEqual(["Early planning", "Shortlisting and tests", "Applications and funding"]);
    for (const stage of Object.values(GUIDE_STAGES)) for (const tool of stage.tools) expect(html).toContain(`href="${tool.href}"`);
  });

  it("links every tool somewhere on the page", () => {
    const html = renderToStaticMarkup(<GuidesByStage />);
    for (const tool of Object.values(RELATED_TOOLS)) expect(html).toContain(`href="${tool.href}"`);
    expect(html).toContain('href="/study-in"');
  });

  it("lists each guide under its own stage only", async () => {
    expect(await render(StageGuides({ stage: "early-planning" }))).toContain('href="/guides/pick-a-country"');
    const tests = await render(StageGuides({ stage: "shortlisting-tests" }));
    expect(tests).toContain('href="/guides/ielts-tips"');
    expect(tests).not.toContain("pick-a-country");
  });

  it("keeps guides without a stage visible under More guides", async () => {
    const html = await render(UnstagedGuides());
    expect(visibleText(html)).toContain("More guides");
    expect(html).toContain('href="/guides/misc"');
    guides = [guide("pick-a-country", "early-planning")];
    expect(await render(UnstagedGuides())).toBe("");
  });

  it("says so when a stage has no guides yet, or the database is down", async () => {
    guides = [];
    expect(visibleText(await render(StageGuides({ stage: "applications-funding" })))).toContain("Guides for this stage are on the way");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    guides = new Error("querySrv ECONNREFUSED");
    expect(visibleText(await render(StageGuides({ stage: "applications-funding" })))).toContain("We can't load guides right now");
  });
});
