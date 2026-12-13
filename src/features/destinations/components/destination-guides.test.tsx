import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicArticleSummary } from "@/features/content/server/content-reads";

vi.mock("next/server", () => ({ connection: async () => undefined }));
const query = vi.hoisted(() => ({ calls: [] as string[][], result: [] as PublicArticleSummary[] | Error }));
vi.mock("@/features/content/server/content-queries", () => ({
  listGuidesForCountries: async (codes: string[]) => {
    query.calls.push(codes);
    if (query.result instanceof Error) throw query.result;
    return query.result;
  },
}));

import { getDestination, guideCountryCodes } from "../lib";
import { DestinationGuides } from "./destination-guides";

const uk = getDestination("uk")!;
const europe = getDestination("europe")!;
const guide: PublicArticleSummary = {
  type: "guide",
  slug: "uk-student-visa",
  title: "UK Student visa, step by step",
  summary: "What to prepare.",
  firstPublishedAt: "2026-12-01T00:00:00.000Z",
  publishedAt: "2026-12-01T00:00:00.000Z",
  stage: "",
};
const render = async (destination = uk) => renderToStaticMarkup((await DestinationGuides({ destination })) ?? <></>);

describe("A6 guides on destination pages", () => {
  beforeEach(() => {
    query.calls = [];
    query.result = [guide];
  });

  it("lists published guides tagged with the destination's country", async () => {
    const html = await render();
    expect(query.calls).toEqual([["GB"]]);
    expect(html).toContain("Guides for studying in the UK");
    expect(html).toMatch(/<a [^>]*href="\/guides\/uk-student-visa"/);
  });

  it("shows nothing when no guide is tagged, or the database is down", async () => {
    query.result = [];
    expect(await render()).toBe("");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    query.result = new Error("querySrv ECONNREFUSED");
    expect(await render()).toBe("");
  });

  it("uses the published countries of a regional overview such as Europe", () => {
    expect(guideCountryCodes(uk)).toEqual(["GB"]);
    const children = guideCountryCodes(europe);
    expect(children.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true);
  });
});
