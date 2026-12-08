import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { DESTINATION_SLUGS, DESTINATIONS, getDestination, RULES_CHANGE_NOTE } from "./destinations";

/** The approved copy. destinations.ts must match it exactly (owner, 2026-12-03). */
const source = readFileSync(fileURLToPath(new URL("../../../../docs/design/destinations-content.md", import.meta.url)), "utf8");

type Parsed = {
  intro: string;
  lifeLine: string;
  facts: { label: string; value: string; note: string }[];
  goodToKnow: { title: string; text: string }[];
  steps: { title: string; text: string }[];
};

function parseCountry(slug: string): Parsed {
  const start = source.indexOf(`(\`${slug}\`)`);
  if (start === -1) throw new Error(`No section for ${slug}`);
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

describe("destination content", () => {
  it("has exactly the five approved destinations", () => {
    expect([...DESTINATION_SLUGS]).toEqual(["uk", "usa", "canada", "australia", "europe"]);
  });

  it.each(DESTINATION_SLUGS)("%s matches destinations-content.md exactly", (slug) => {
    const expected = parseCountry(slug);
    const actual = DESTINATIONS[slug];
    expect(actual.intro).toBe(expected.intro);
    expect(actual.lifeBand.line).toBe(expected.lifeLine);
    expect(actual.facts).toEqual(expected.facts);
    expect(actual.goodToKnow).toEqual(expected.goodToKnow);
    expect(actual.steps).toEqual(expected.steps);
  });

  it("has no [bracketed] placeholders anywhere", () => {
    const strings: string[] = [];
    JSON.stringify(DESTINATIONS, (_key, value: unknown) => {
      if (typeof value === "string") strings.push(value);
      return value;
    });
    expect(strings.length).toBeGreaterThan(100);
    expect(strings.filter((text) => /[[\]]/.test(text))).toEqual([]);
  });

  it("keeps the cost calculator band to the UK and the video to the UK", () => {
    expect(DESTINATION_SLUGS.filter((slug) => DESTINATIONS[slug].costCalculator)).toEqual(["uk"]);
    expect(DESTINATION_SLUGS.filter((slug) => DESTINATIONS[slug].lifeBand.video)).toEqual(["uk"]);
  });

  it("finds known countries and rejects anything else", () => {
    expect(getDestination("uk")?.title).toBe("Study in the UK");
    for (const unknown of ["france", "UK", "", "constructor", "__proto__", "uk/"]) expect(getDestination(unknown)).toBeNull();
  });

  it("doesn't promise a pre-filtered finder (it can't open filtered from a link yet)", () => {
    for (const slug of DESTINATION_SLUGS) {
      const [first] = DESTINATIONS[slug].steps;
      expect(first.text).toBe(`Use the university finder to compare courses in ${DESTINATIONS[slug].name}.`);
      expect(JSON.stringify(DESTINATIONS[slug])).not.toMatch(/filtered to/i);
    }
  });

  it("uses the approved rules-change line", () => {
    expect(source).toContain(RULES_CHANGE_NOTE);
  });
});
