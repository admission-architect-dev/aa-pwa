import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { DESTINATIONS, NEEDS_SOURCE, NEEDS_VERIFICATION, PAKISTAN_ATTESTATION } from "./destinations";
import { TAG_DEFINITIONS } from "./tags";
import type { FactKey } from "./types";

/** The approved copy. Destinations that have a section there must match it exactly (owner, 2026-12-03). */
const source = readFileSync(fileURLToPath(new URL("../../../../docs/design/destinations-content.md", import.meta.url)), "utf8");

type Parsed = {
  intro: string;
  lifeLine: string;
  facts: { label: string; value: string; note: string }[];
  goodToKnow: { title: string; text: string }[];
  steps: { title: string; text: string }[];
};

function parseCountry(slug: string): Parsed | null {
  const start = source.indexOf(`(\`${slug}\`)`);
  if (start === -1) return null;
  const end = source.indexOf("\n## ", start);
  const block = source.slice(start, end === -1 ? undefined : end);
  const after = (heading: string) => block.slice(block.indexOf(heading) + heading.length);
  const numbered = (text: string) =>
    [...text.matchAll(/^\d+\. (.+?) — (.+)$/gm)].slice(0, 4).map(([, title, rest]) => ({ title: title.trim(), text: rest.trim() }));
  return {
    intro: block.match(/^- intro: (.+)$/m)![1].trim(),
    lifeLine: block.match(/· line "(.+?)"/)![1],
    facts: [...block.matchAll(/^\| (?!label|---)(.+?) \| (.+?) \| (.+?) \|$/gm)].map(([, label, value, note]) => ({ label, value, note })),
    goodToKnow: numbered(after("Good to know").split("Steps")[0]),
    steps: numbered(after("Steps")),
  };
}

/** Governments, the EU, and the national agencies France, Germany and Finland run for students. */
const OFFICIAL_DOMAINS = ["gov.uk", "gov", "canada.ca", "gov.au", "gouv.fr", "campusfrance.org", "make-it-in-germany.com", "diplo.de", "europa.eu", "studyinfinland.fi"];
const isOfficialHost = (host: string) => OFFICIAL_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));

const FACT_KEYS: FactKey[] = ["bachelorLength", "masterLength", "intakes", "tuition", "postStudyWork"];
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Every string a student can see: everything except image/video paths and the staff-only source fields. */
function studentStrings(value: unknown, key = ""): string[] {
  if (["source", "checked", "src", "poster", "slug", "partOf", "tags", "tag", "finderCountry", "key", "dateModified", "url"].includes(key)) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap((item) => studentStrings(item));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([childKey, child]) => studentStrings(child, childKey));
  return [];
}

/** Every { source, checked } pair in the data. */
function sourcedItems(value: unknown): { source: string; checked: string }[] {
  if (Array.isArray(value)) return value.flatMap(sourcedItems);
  if (value && typeof value === "object") {
    const own = "source" in value && "checked" in value ? [value as { source: string; checked: string }] : [];
    return [...own, ...Object.values(value).flatMap(sourcedItems)];
  }
  return [];
}

const each = DESTINATIONS.map((destination) => [destination.slug, destination] as const);
const published = each.filter(([, destination]) => destination.published);

describe("destination data", () => {
  it("has unique, URL-safe slugs", () => {
    const slugs = DESTINATIONS.map((destination) => destination.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z][a-z-]*$/);
  });

  it.each(each)("%s has every required field", (_slug, destination) => {
    for (const text of [destination.name, destination.shortName, destination.region, destination.title, destination.intro, destination.lifeBand.line])
      expect(text.trim()).not.toBe("");
    expect(destination.facts.map((item) => item.key).sort()).toEqual([...FACT_KEYS].sort());
    for (const item of destination.facts) expect(item.value.trim() && item.note.trim()).toBeTruthy();
    expect(destination.workRights.text.trim()).not.toBe("");
    expect(destination.englishTest.text.trim()).not.toBe("");
    expect(destination.goodToKnow.length).toBeGreaterThan(0);
    expect(destination.fromPakistan.visa.length).toBeGreaterThan(0);
    expect(destination.steps.length).toBeGreaterThan(0);
    expect(destination.faq.length).toBeGreaterThan(0);
    for (const item of destination.faq) expect(item.question.endsWith("?") && item.answer.trim() !== "").toBe(true);
    expect(destination.tags.length).toBeGreaterThan(0);
    for (const tag of destination.tags) expect(TAG_DEFINITIONS.map((definition) => definition.tag)).toContain(tag);
    expect(destination.dateModified).toMatch(ISO_DATE);
    if (destination.partOf) expect(DESTINATIONS.map((other) => other.slug)).toContain(destination.partOf);
  });

  it.each(published)("%s has a title of at most 60 characters and a 145 to 160 character description", (_slug, destination) => {
    expect(destination.seo.title.length).toBeLessThanOrEqual(60);
    expect(destination.seo.description.length).toBeGreaterThanOrEqual(145);
    expect(destination.seo.description.length).toBeLessThanOrEqual(160);
  });

  it("gives every tag page a unique title of at most 60 characters and a 145 to 160 character description", () => {
    const titles = [...DESTINATIONS.map((destination) => destination.seo.title), ...TAG_DEFINITIONS.map((definition) => definition.seo.title)];
    expect(new Set(titles).size).toBe(titles.length);
    for (const definition of TAG_DEFINITIONS) {
      expect(definition.seo.title.length).toBeLessThanOrEqual(60);
      expect(definition.seo.description.length).toBeGreaterThanOrEqual(145);
      expect(definition.seo.description.length).toBeLessThanOrEqual(160);
    }
  });

  it("records an official source and check date for every fact, or marks it as needing one", () => {
    const items = sourcedItems([DESTINATIONS, PAKISTAN_ATTESTATION]);
    expect(items.length).toBeGreaterThan(50);
    for (const item of items) {
      if (item.source === NEEDS_SOURCE || item.source === NEEDS_VERIFICATION) expect(item.checked).toBe("");
      else {
        expect(item.source).toMatch(/^https:\/\//);
        expect(item.checked).toMatch(ISO_DATE);
      }
    }
  });

  it.each(published)("%s has 3 to 5 official links: https, an official domain, and a page we already hold as a source", (_slug, destination) => {
    const urls = destination.officialLinks.map((link) => link.url);
    expect(urls.length).toBeGreaterThanOrEqual(3);
    expect(urls.length).toBeLessThanOrEqual(5);
    expect(new Set(urls).size).toBe(urls.length);
    const held = sourcedItems([DESTINATIONS, PAKISTAN_ATTESTATION]).map((item) => item.source);
    for (const { label, url } of destination.officialLinks) {
      expect(label.trim()).not.toBe("");
      expect(url).toMatch(/^https:\/\//);
      expect(isOfficialHost(new URL(url).hostname), url).toBe(true);
      expect(held, url).toContain(url);
    }
  });

  it("accepts only official domains, not lookalikes, universities or agents", () => {
    for (const host of ["www.gov.uk", "travel.state.gov", "www.canada.ca", "immi.homeaffairs.gov.au", "home-affairs.ec.europa.eu"]) expect(isOfficialHost(host), host).toBe(true);
    for (const host of ["gov.uk.example.com", "notgov.uk", "www.rmit.edu.au", "www.ielts.org", "example.com"]) expect(isOfficialHost(host), host).toBe(false);
  });

  it("gives drafts no official links", () => {
    for (const destination of DESTINATIONS.filter((item) => !item.published)) expect(destination.officialLinks).toEqual([]);
  });

  it.each(each.filter(([slug]) => parseCountry(slug)))("%s matches destinations-content.md exactly", (slug, destination) => {
    const expected = parseCountry(slug)!;
    expect(destination.intro).toBe(expected.intro);
    expect(destination.lifeBand.line).toBe(expected.lifeLine);
    expect(destination.facts.map(({ label, value, note }) => ({ label, value, note }))).toEqual(expected.facts);
    expect(destination.goodToKnow.map(({ title, text }) => ({ title, text }))).toEqual(expected.goodToKnow);
    expect(destination.steps).toEqual(expected.steps);
  });

  it("A4: adds the twelve new countries, publishing only those whose key facts are all confirmed", () => {
    const added = ["france", "finland", "germany", "ireland", "spain", "italy", "hungary", "sweden", "new-zealand", "malaysia", "uae", "turkey"];
    const slugs = DESTINATIONS.map((destination) => destination.slug);
    expect(slugs).toEqual(expect.arrayContaining(added));
    expect(DESTINATIONS.filter((destination) => destination.published).map((destination) => destination.slug)).toEqual([
      "uk",
      "usa",
      "canada",
      "australia",
      "europe",
      "france",
      "finland",
    ]);
    for (const slug of added) expect(DESTINATIONS.find((destination) => destination.slug === slug)?.finderCountry).toMatch(/^[A-Z]{2}$/);
    const european = ["france", "finland", "germany", "ireland", "spain", "italy", "hungary", "sweden"];
    for (const slug of european) expect(DESTINATIONS.find((destination) => destination.slug === slug)?.partOf).toBe("europe");
  });

  it.each(published.filter(([slug]) => ["france", "finland"].includes(slug)))("%s has every key fact confirmed from an official source", (_slug, destination) => {
    const keyFacts = destination.facts.filter((item) => ["intakes", "tuition", "postStudyWork"].includes(item.key));
    const confirmed = [...keyFacts, destination.workRights, ...destination.fromPakistan.visa];
    for (const item of confirmed) {
      expect(item.source).toMatch(/^https:\/\//);
      expect(item.checked).toMatch(ISO_DATE);
    }
    expect(sourcedItems(destination).filter((item) => item.source === NEEDS_VERIFICATION).length).toBeLessThanOrEqual(3);
  });

  it("uses no unofficial sources", () => {
    const sources = sourcedItems([DESTINATIONS, PAKISTAN_ATTESTATION]).map((item) => item.source);
    expect(sources.filter((url) => /ukcisa|collegeboard|timeshighereducation/.test(url))).toEqual([]);
  });

  it("keeps the facts confirmed on 13 Dec 2026", () => {
    const bySlug = (slug: string) => DESTINATIONS.find((destination) => destination.slug === slug)!;
    const uk = bySlug("uk");
    const ukTuition = uk.facts.find((item) => item.key === "tuition")!;
    expect(`${ukTuition.value}. ${ukTuition.note}`).toBe("Fees vary by university and course. Check the programme page for the exact fee.");
    expect(uk.workRights.source).toBe("https://www.gov.uk/guidance/immigration-rules/immigration-rules-appendix-student");
    expect(uk.fromPakistan.visa.map((item) => item.text)).toContain(
      "Visa application centres in Pakistan are in Islamabad, Lahore and Karachi, plus Mirpur for an extra fee.",
    );

    const usTuition = bySlug("usa").facts.find((item) => item.key === "tuition")!;
    expect(usTuition.value).toBe("About $40,700");
    expect(usTuition.note).toContain("2022–23");
    expect(usTuition.source).toBe("https://nces.ed.gov/fastfacts/display.asp?id=76");

    const canada = bySlug("canada");
    const fee = canada.fromPakistan.visa.find((item) => item.text.includes("CAD 150"))!;
    expect(fee.text).toBe("The study permit fee is CAD 150, plus CAD 85 for biometrics.");
    expect(fee.source).toBe("https://ircc.canada.ca/english/information/fees/fees.asp");
    expect(canada.faq.map((item) => item.answer)).toContain(fee.text);

    const australia = bySlug("australia").fromPakistan.visa.map((item) => item.text).join(" ");
    expect(australia).toContain("Australian Biometrics Collection Centre. No appointment is needed.");
    expect(australia).toContain("Australian Immi App");
  });

  it("leaves out facts that could not be confirmed", () => {
    const text = studentStrings(DESTINATIONS).join(" ");
    expect(text).not.toMatch(/£10,000|£26,000|\$45,000/);
    const europe = DESTINATIONS.find((destination) => destination.slug === "europe")!;
    expect(studentStrings(europe.fromPakistan).join(" ")).not.toMatch(/Ireland/);
  });

  it("keeps 21 approved facts marked as needing a source", () => {
    expect(sourcedItems([DESTINATIONS, PAKISTAN_ATTESTATION]).filter((item) => item.source === NEEDS_SOURCE)).toHaveLength(21);
  });

  it("has no brackets, verified badges or guarantees in student-facing copy", () => {
    const strings = studentStrings([DESTINATIONS, PAKISTAN_ATTESTATION, TAG_DEFINITIONS]);
    expect(strings.length).toBeGreaterThan(150);
    expect(strings.filter((text) => /[[\]()]/.test(text))).toEqual([]);
    expect(strings.filter((text) => /\bverified\b|\bupdated 20\d\d\b/i.test(text))).toEqual([]);
    expect(strings.filter((text) => /guarantee/i.test(text))).toEqual([]);
  });

  it("uses the brand name The Admission Architect only", () => {
    for (const text of studentStrings([DESTINATIONS, TAG_DEFINITIONS]))
      for (const match of text.matchAll(/Admission Architect/g)) expect(text.slice(Math.max(0, match.index - 4), match.index)).toBe("The ");
  });

  it("never claims mentors studied abroad", () => {
    expect(studentStrings([DESTINATIONS, TAG_DEFINITIONS]).filter((text) => /mentors? (who )?(have )?studied/i.test(text))).toEqual([]);
  });
});
