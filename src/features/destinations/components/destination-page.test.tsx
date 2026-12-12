import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { generateStaticParams } from "@/app/(public)/study-in/[country]/page";

import { DESTINATIONS, PAKISTAN_ATTESTATION } from "../data/destinations";
import { jsonLdFaq, jsonLdNodes, visibleFaq, visibleText } from "../test-helpers";
import { DestinationFromParams, RULES_CHANGE_NOTE } from "./destination-page";

const render = async (country: string) => renderToStaticMarkup(await DestinationFromParams({ params: Promise.resolve({ country }) }));
const slugs = DESTINATIONS.map((destination) => destination.slug);
const each = DESTINATIONS.map((destination) => [destination.slug, destination] as const);

/** Staff-only sources: none of their URLs or hosts may reach a student page. */
function sourceUrls(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(sourceUrls);
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([key, child]) => (key === "source" && typeof child === "string" && child.startsWith("http") ? [child] : sourceUrls(child)));
  return [];
}
const urls = sourceUrls([DESTINATIONS, PAKISTAN_ATTESTATION]);
const hosts = [...new Set(urls.map((url) => new URL(url).hostname))];

describe("Study-in destination pages", () => {
  it("prerenders every destination in the data", () => {
    expect(generateStaticParams()).toEqual(slugs.map((country) => ({ country })));
  });

  it("returns 404 for an unknown country", async () => {
    await expect(render("france")).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
    await expect(render("__proto__")).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it.each(each)("%s shows its key facts table, essentials, From Pakistan section and FAQ", async (slug, destination) => {
    const html = await render(slug);
    const text = visibleText(html);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(text).toContain(destination.title);
    expect(html).toMatch(/<table[\s\S]*Key facts about studying in/);
    for (const item of destination.facts) {
      expect(text).toContain(item.value);
      expect(text).toContain(item.note);
    }
    expect(text).toContain(destination.workRights.text);
    expect(text).toContain("Admission and visa essentials");
    expect(text).toContain(destination.englishTest.text);
    for (const item of destination.goodToKnow) expect(text).toContain(item.text);
    expect(text).toContain(RULES_CHANGE_NOTE);
    expect(text).toContain("Applying from Pakistan");
    for (const item of [...PAKISTAN_ATTESTATION, ...destination.fromPakistan.visa]) expect(text).toContain(item.text);
    for (const step of destination.steps) expect(text).toContain(step.title);
  });

  it.each(each)("%s has FAQ JSON-LD that matches the visible FAQ exactly", async (slug, destination) => {
    const html = await render(slug);
    const expected = destination.faq.map(({ question, answer }) => ({ question, answer }));
    expect(visibleFaq(html)).toEqual(expected);
    expect(jsonLdFaq(html)).toEqual(expected);
  });

  it.each(each)("%s has WebPage and BreadcrumbList JSON-LD with dateModified from the data", async (slug, destination) => {
    const nodes = jsonLdNodes(await render(slug));
    const page = nodes.find((node) => node["@type"] === "WebPage");
    expect(page?.dateModified).toBe(destination.dateModified);
    expect(page?.url).toMatch(new RegExp(`/study-in/${slug}$`));
    const crumbs = nodes.find((node) => node["@type"] === "BreadcrumbList") as { itemListElement: { name: string; item: string }[] } | undefined;
    expect(crumbs?.itemListElement.map((item) => item.name)).toEqual(["Home", "Destinations", destination.title]);
    expect(crumbs?.itemListElement[1].item).toMatch(/\/study-in$/);
  });

  it.each(each)("%s has no brackets in its copy and no placeholder links", async (slug) => {
    const html = await render(slug);
    expect(visibleText(html)).not.toMatch(/[[\]()]/);
    expect(html).not.toContain('href="#"');
  });

  it.each(each)("%s never shows the staff-only sources or check dates", async (slug) => {
    const html = await render(slug);
    expect(urls.length).toBeGreaterThan(20);
    for (const host of hosts) expect(html).not.toContain(host);
    expect(html).not.toMatch(/href="https?:/);
    expect(html).not.toContain("needs-source");
    expect(visibleText(html)).not.toMatch(/checked (on )?\d|re-check|staff only|last checked/i);
  });

  it.each(each)("%s links to the university finder, pre-set to its country when the finder has one", async (slug, destination) => {
    const html = await render(slug);
    const href = destination.finderCountry ? `/university-finder?country=${destination.finderCountry}` : "/university-finder";
    expect(html).toContain(`href="${href}"`);
  });

  it("shows the cost calculator band only where the calculator has data", async () => {
    for (const destination of DESTINATIONS) expect((await render(destination.slug)).includes('href="/cost-calculator"')).toBe(destination.costCalculator);
  });

  it("plays the London video on the UK page and uses still photos elsewhere", async () => {
    const uk = await render("uk");
    expect(uk).toContain('src="/videos/aa-london-reel.mp4"');
    expect(uk).toMatch(/(Play|Pause) video of life in the UK<\/button>/);
    for (const destination of DESTINATIONS.filter((item) => !item.lifeBand.video)) expect(await render(destination.slug)).not.toContain("<video");
  });

  it.each(each)("%s links back to the hub, to every other destination and to its shortlists", async (slug) => {
    const html = await render(slug);
    expect(html).toContain('href="/study-in"');
    for (const other of slugs.filter((item) => item !== slug)) expect(html).toContain(`href="/study-in/${other}"`);
    expect(html).not.toContain(`href="/study-in/${slug}"`);
  });
});
