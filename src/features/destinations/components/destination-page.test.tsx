import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { generateStaticParams } from "@/app/(public)/study-in/[country]/page";

import { DESTINATIONS, PAKISTAN_ATTESTATION } from "../data/destinations";
import { jsonLdFaq, jsonLdNodes, visibleFaq, visibleText } from "../test-helpers";
import { DestinationFromParams, RULES_CHANGE_NOTE } from "./destination-page";

/** Only published destinations have a page; drafts are tested in data/destinations.test.ts. */
const LIVE = DESTINATIONS.filter((destination) => destination.published);

const render = async (country: string) => renderToStaticMarkup(await DestinationFromParams({ params: Promise.resolve({ country }) }));
const slugs = LIVE.map((destination) => destination.slug);
const each = LIVE.map((destination) => [destination.slug, destination] as const);

/** Staff-only sources: none of their URLs or hosts may reach a student page. */
function sourceUrls(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(sourceUrls);
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([key, child]) => (key === "source" && typeof child === "string" && child.startsWith("http") ? [child] : sourceUrls(child)));
  return [];
}
const urls = sourceUrls([DESTINATIONS, PAKISTAN_ATTESTATION]);
const checks = LIVE.flatMap((destination) => [...destination.facts, ...destination.goodToKnow, ...destination.faq]).filter((item) => item.checked);
const hosts = [...new Set(urls.map((url) => new URL(url).hostname))];

describe("Study-in destination pages", () => {
  it("prerenders every destination in the data", () => {
    expect(generateStaticParams()).toEqual(slugs.map((country) => ({ country })));
  });

  it("returns 404 for an unknown country", async () => {
    await expect(render("atlantis")).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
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
    const region = destination.partOf ? [LIVE.find((other) => other.slug === destination.partOf)!.title] : [];
    expect(crumbs?.itemListElement.map((item) => item.name)).toEqual(["Home", "Destinations", ...region, destination.title]);
    expect(crumbs?.itemListElement[1].item).toMatch(/\/study-in$/);
  });

  it("A4: links country pages and the Europe overview both ways, and never links a draft", async () => {
    const europe = await render("europe");
    for (const slug of ["france", "finland"]) expect(europe).toContain(`href="/study-in/${slug}"`);
    expect(europe).not.toContain('href="/study-in/germany"');
    const france = visibleText(await render("france"));
    expect(france).toContain("More countries in Europe");
    expect(france).toContain("Our guide to studying in Europe");
    const html = await render("france");
    expect(html).toMatch(/<nav aria-label="Breadcrumb"[\s\S]*?href="\/study-in\/europe"[\s\S]*?<\/nav>/);
    expect(html).toContain('href="/study-in/finland"');
    for (const draft of ["germany", "ireland", "malaysia"]) await expect(render(draft)).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it.each(each)("%s has no brackets in its copy and no placeholder links", async (slug) => {
    const html = await render(slug);
    expect(visibleText(html)).not.toMatch(/[[\]()]/);
    expect(html).not.toContain('href="#"');
  });

  it.each(each)("%s never shows the staff-only sources or check dates", async (slug, destination) => {
    const html = await render(slug);
    expect(urls.length).toBeGreaterThan(20);
    // The hand-picked official links are the one exception: exactly those addresses, once each, as links.
    const official = destination.officialLinks.map((link) => link.url);
    expect([...html.matchAll(/href="(https?:[^"]*)"/g)].map(([, href]) => href)).toEqual(official);
    const rest = official.reduce((page, url) => page.replace(`href="${url}"`, ""), html);
    for (const host of hosts) expect(rest).not.toContain(host);
    expect(rest).not.toMatch(/href="https?:/);
    for (const { checked } of checks) expect(html.replaceAll(destination.dateModified, "")).not.toContain(checked);
    expect(html).not.toContain("needs-source");
    expect(visibleText(html)).not.toMatch(/checked (on )?\d|re-check|staff only|last checked/i);
  });

  it.each(each)("%s shows the author and the date from dateModified, on the page and in its JSON-LD", async (slug, destination) => {
    const html = await render(slug);
    expect(html).toMatch(/<a [^>]*rel="author"[^>]*href="\/about#founder"[^>]*>Haider<\/a>, Co-founder &amp; CEO/);
    const [year, month, day] = destination.dateModified.split("-").map(Number);
    const shown = `${day} ${new Date(Date.UTC(year, month - 1, day)).toLocaleString("en-GB", { month: "long", timeZone: "UTC" })} ${year}`;
    expect(html).toContain(`Last updated <time dateTime="${destination.dateModified}">${shown}</time>`);
    const page = jsonLdNodes(html).find((node) => node["@type"] === "WebPage") as { author?: Record<string, unknown> } | undefined;
    expect(page?.author).toMatchObject({ "@type": "Person", name: "Haider", jobTitle: "Co-founder & CEO", "@id": expect.stringMatching(/\/about#founder$/) });
  });

  it.each(each)("%s lists its official pages above the FAQ", async (slug, destination) => {
    const html = await render(slug);
    const heading = html.indexOf("Official pages to check before you apply");
    expect(heading).toBeGreaterThan(-1);
    expect(heading).toBeLessThan(html.indexOf('id="destination-faq-title"'));
    for (const link of destination.officialLinks) expect(visibleText(html)).toContain(link.label);
  });

  it.each(each)("%s links to the university finder, pre-set to its country when the finder has one", async (slug, destination) => {
    const html = await render(slug);
    const href = destination.finderCountry ? `/university-finder?country=${destination.finderCountry}` : "/university-finder";
    expect(html).toContain(`href="${href}"`);
  });

  it("shows the cost calculator band only where the calculator has data", async () => {
    for (const destination of LIVE) expect((await render(destination.slug)).includes('href="/cost-calculator"')).toBe(destination.costCalculator);
  });

  it("plays the London video on the UK page and uses still photos elsewhere", async () => {
    const uk = await render("uk");
    expect(uk).toContain('src="/videos/aa-london-reel.mp4"');
    expect(uk).toMatch(/(Play|Pause) video of life in the UK<\/button>/);
    for (const destination of LIVE.filter((item) => !item.lifeBand.video)) expect(await render(destination.slug)).not.toContain("<video");
  });

  it.each(each)("%s links back to the hub, to every other destination and to its shortlists", async (slug) => {
    const html = await render(slug);
    expect(html).toContain('href="/study-in"');
    for (const other of slugs.filter((item) => item !== slug)) expect(html).toContain(`href="/study-in/${other}"`);
    expect(html).not.toContain(`href="/study-in/${slug}"`);
  });
});
