import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { generateStaticParams as bestForParams } from "@/app/(public)/study-in/best-for/[tag]/page";
import { metadata as hubMetadata } from "@/app/(public)/study-in/page";

import { DESTINATIONS } from "../data/destinations";
import { TAG_DEFINITIONS } from "../data/tags";
import { bestForFaq, destinationsWithTag, eligibleTags, hubFaq } from "../lib";
import { listPageJsonLd } from "../seo";
import { jsonLdFaq, jsonLdNodes, visibleFaq, visibleText } from "../test-helpers";
import { BestForFromParams } from "./best-for-page";
import { activeFilter, HubComparison } from "./hub-page";
import { FaqSection, JsonLd } from "./shared";

/** Only published destinations have a page; drafts are tested in data/destinations.test.ts. */
const LIVE = DESTINATIONS.filter((destination) => destination.published);

const eligible = eligibleTags();
const ineligible = TAG_DEFINITIONS.filter((definition) => !eligible.includes(definition));
const rowCount = (html: string) => html.match(/<tbody[\s\S]*<\/tbody>/)![0].match(/<tr\b/g)?.length ?? 0;

describe("destination hub", () => {
  it("renders every destination as a row of a real table, with a link to its page", () => {
    const html = renderToStaticMarkup(<HubComparison active={null} />);
    expect(html).toContain("<table");
    expect(rowCount(html)).toBe(LIVE.length);
    for (const destination of LIVE) expect(html).toContain(`href="/study-in/${destination.slug}"`);
    for (const column of ["Main intakes", "Typical yearly tuition", "Work while you study", "Work after you graduate"]) expect(html).toContain(column);
  });

  it("shows the number of destinations from the data", () => {
    expect(visibleText(renderToStaticMarkup(<HubComparison active={null} />))).toContain(`Showing ${LIVE.length} destinations`);
  });

  it("has a chip, as a real link, only for tags with at least two destinations", () => {
    const html = renderToStaticMarkup(<HubComparison active={null} />);
    expect(eligible.length).toBeGreaterThan(0);
    for (const definition of eligible) expect(html).toMatch(new RegExp(`<a [^>]*href="/study-in\\?filter=${definition.tag}"`));
    for (const definition of ineligible) expect(html).not.toContain(`filter=${definition.tag}`);
  });

  it.each(eligible.map((definition) => [definition.tag, definition] as const))("filters to %s and counts the filtered rows", (tag, definition) => {
    const html = renderToStaticMarkup(<HubComparison active={tag} />);
    const shown = destinationsWithTag(definition.tag);
    expect(rowCount(html)).toBe(shown.length);
    expect(visibleText(html)).toContain(`Showing ${shown.length} destination`);
    expect(html).toMatch(new RegExp(`<a [^>]*href="/study-in\\?filter=${tag}"[^>]*>|<a [^>]*aria-current="page"[^>]*href="/study-in\\?filter=${tag}"`));
    expect(html).toMatch(/aria-current="page"/);
  });

  it("ignores a filter that has no chip", () => {
    for (const definition of eligible) expect(activeFilter({ filter: definition.tag })).toBe(definition.tag);
    for (const value of ["nonsense", "", "$ne", ...ineligible.map((definition) => definition.tag)]) expect(activeFilter({ filter: value })).toBeNull();
    expect(activeFilter({ filter: ["nonsense", "post-study-work"] })).toBeNull();
    expect(activeFilter({})).toBeNull();
  });

  it("canonicalises every filtered view to /study-in", () => {
    expect(hubMetadata.alternates?.canonical).toBe("/study-in");
  });

  it("has a title of at most 60 characters and a 145 to 160 character description", () => {
    const title = (hubMetadata.title as { absolute: string }).absolute;
    expect(title.length).toBeLessThanOrEqual(60);
    expect(hubMetadata.description!.length).toBeGreaterThanOrEqual(145);
    expect(hubMetadata.description!.length).toBeLessThanOrEqual(160);
  });

  it("has FAQ and ItemList JSON-LD that match the visible page", () => {
    const faq = hubFaq();
    const html = renderToStaticMarkup(
      <>
        <JsonLd data={listPageJsonLd("Study destinations", LIVE, faq)} />
        <FaqSection id="t" faq={faq} />
      </>,
    );
    expect(visibleFaq(html)).toEqual(faq);
    expect(jsonLdFaq(html)).toEqual(visibleFaq(html));
    const list = jsonLdNodes(html).find((node) => node["@type"] === "ItemList") as { numberOfItems: number } | undefined;
    expect(list?.numberOfItems).toBe(LIVE.length);
  });
});

describe('"best for" pages', () => {
  const render = async (tag: string) => renderToStaticMarkup(await BestForFromParams({ params: Promise.resolve({ tag }) }));

  it("are generated only for tags with at least two destinations", () => {
    expect(bestForParams()).toEqual(eligible.map((definition) => ({ tag: definition.tag })));
  });

  it("404 for tags with fewer than two destinations, and for unknown tags", async () => {
    for (const tag of [...ineligible.map((definition) => definition.tag), "nonsense"]) await expect(render(tag)).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it.each(eligible.map((definition) => [definition.tag, definition] as const))("%s has its H1, intro, filtered table, links and matching FAQ JSON-LD", async (tag, definition) => {
    const html = await render(tag);
    const destinations = destinationsWithTag(definition.tag);
    expect(visibleText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/)![1])).toBe(definition.h1);
    expect(visibleText(html)).toContain(definition.intro);
    expect(rowCount(html)).toBe(destinations.length);
    for (const destination of destinations) expect(html).toContain(`href="/study-in/${destination.slug}"`);
    expect(visibleFaq(html)).toEqual(bestForFaq(definition, destinations));
    expect(jsonLdFaq(html)).toEqual(visibleFaq(html));
    const list = jsonLdNodes(html).find((node) => node["@type"] === "ItemList") as { numberOfItems: number } | undefined;
    expect(list?.numberOfItems).toBe(destinations.length);
    expect(visibleText(html)).not.toMatch(/[[\]()]/);
  });
});

/** No component or route may hard-code how many destinations there are: counts come from the data. */
describe("no hard-coded destination counts", () => {
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
  const files = [
    ...walk(join(root, "features/destinations")),
    ...walk(join(root, "app/(public)/study-in")),
    join(root, "features/content/components/home-destinations.tsx"),
    join(root, "constants/navigation.ts"),
  ].filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path));
  const NUMBER = "\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty";
  const pattern = new RegExp(`\\b(${NUMBER})\\s+(study\\s+)?(destinations?|countries|country guides)\\b`, "i");

  it.each(files.map((path) => [path.slice(root.length), path]))("%s has no literal country count", (_name, path) => {
    expect(readFileSync(path, "utf8")).not.toMatch(pattern);
  });

  it("checks a meaningful set of files", () => {
    expect(files.length).toBeGreaterThan(8);
  });

  it("catches a literal count", () => {
    expect("Compare 13 destinations").toMatch(pattern);
    expect("our five destinations").toMatch(pattern);
    expect("Showing {countLabel(shown.length)}").not.toMatch(pattern);
  });
});
