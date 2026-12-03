import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { generateStaticParams } from "@/app/(public)/study-in/[country]/page";

import { DESTINATION_SLUGS, DESTINATIONS, RULES_CHANGE_NOTE } from "../constants/destinations";
import { DestinationFromParams } from "./destination-sections";

const render = async (country: string) => renderToStaticMarkup(await DestinationFromParams({ params: Promise.resolve({ country }) }));
const visibleText = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");

/** Staff-only sources: none of their URLs or hosts may reach a student page. */
const sources = readFileSync(fileURLToPath(new URL("../../../../docs/design/destinations-sources.md", import.meta.url)), "utf8");
const sourceUrls = [...sources.matchAll(/https?:\/\/[^\s)]+/g)].map(([url]) => url);
const sourceHosts = [...new Set(sourceUrls.map((url) => new URL(url).hostname))];

describe("Study-in destination pages", () => {
  it("prerenders exactly the five destinations", () => {
    expect(generateStaticParams()).toEqual(DESTINATION_SLUGS.map((country) => ({ country })));
    expect(DESTINATION_SLUGS).toHaveLength(5);
  });

  it("returns 404 for an unknown country", async () => {
    await expect(render("france")).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it.each(DESTINATION_SLUGS)("%s shows its facts, four 'Good to know' items and the rules-change line", async (slug) => {
    const destination = DESTINATIONS[slug];
    const html = await render(slug);
    const text = visibleText(html);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(text).toContain(destination.title);
    for (const fact of destination.facts) {
      expect(text).toContain(fact.value);
      expect(text).toContain(fact.note);
    }
    expect(destination.goodToKnow).toHaveLength(4);
    for (const item of destination.goodToKnow ?? []) expect(text).toContain(item.text);
    expect(text).toContain(RULES_CHANGE_NOTE);
    for (const step of destination.steps) expect(text).toContain(step.title);
  });

  it.each(DESTINATION_SLUGS)("%s has no [ or ] placeholder and no placeholder links", async (slug) => {
    const html = await render(slug);
    expect(visibleText(html)).not.toMatch(/[[\]]/);
    expect(html).not.toContain('href="#"');
  });

  it.each(DESTINATION_SLUGS)("%s never shows the staff-only sources or check dates", async (slug) => {
    const html = await render(slug);
    expect(sourceUrls.length).toBeGreaterThan(20);
    for (const host of sourceHosts) expect(html).not.toContain(host);
    expect(html).not.toMatch(/href="https?:/);
    expect(visibleText(html)).not.toMatch(/checked (on )?\d|re-check|staff only/i);
  });

  it("shows the cost calculator band on the UK page only", async () => {
    for (const slug of DESTINATION_SLUGS) {
      const html = await render(slug);
      expect(html.includes('href="/cost-calculator"')).toBe(slug === "uk");
    }
  });

  it("plays the London video on the UK page and uses still photos elsewhere", async () => {
    const uk = await render("uk");
    expect(uk).toContain('src="/videos/aa-london-reel.mp4"');
    expect(uk).toMatch(/(Play|Pause) video of life in the UK<\/button>/);
    for (const slug of DESTINATION_SLUGS.filter((s) => s !== "uk")) expect(await render(slug)).not.toContain("<video");
  });

  it("links to the other four destinations", async () => {
    const html = await render("canada");
    for (const slug of ["uk", "usa", "australia", "europe"]) expect(html).toContain(`href="/study-in/${slug}"`);
    expect(html).not.toContain('href="/study-in/canada"');
  });
});
