import { describe, expect, it } from "vitest";

import { DESTINATIONS } from "./data/destinations";
import { TAG_DEFINITIONS } from "./data/tags";
import type { Destination, DestinationTag } from "./data/types";
import { countLabel, destinationsWithTag, eligibleTags, getDestination, getEligibleTag, hubFaq, listNames, MIN_DESTINATIONS_PER_TAG } from "./lib";

/** Synthetic destinations: copies of real entries with only the slug, name and tags changed. */
const fake = (slug: string, tags: DestinationTag[]): Destination => ({ ...DESTINATIONS[0], slug, name: slug, tags });

describe("destination helpers", () => {
  it("finds known destinations and rejects anything else", () => {
    expect(getDestination("uk")?.title).toBe("Study in the UK");
    for (const unknown of ["france", "UK", "", "constructor", "__proto__", "uk/"]) expect(getDestination(unknown)).toBeNull();
  });

  it("only makes a tag eligible once at least two destinations carry it", () => {
    expect(MIN_DESTINATIONS_PER_TAG).toBe(2);
    const one = [fake("a", ["close-to-home"]), fake("b", ["post-study-work"])];
    expect(eligibleTags(one).map((definition) => definition.tag)).toEqual([]);
    const two = [...one, fake("c", ["close-to-home"])];
    expect(eligibleTags(two).map((definition) => definition.tag)).toEqual(["close-to-home"]);
  });

  it("matches the real data: every eligible tag has two or more destinations, every other tag fewer", () => {
    const eligible = new Set(eligibleTags().map((definition) => definition.tag));
    for (const definition of TAG_DEFINITIONS) {
      const count = destinationsWithTag(definition.tag).length;
      expect(eligible.has(definition.tag)).toBe(count >= MIN_DESTINATIONS_PER_TAG);
      expect(getEligibleTag(definition.tag) !== null).toBe(count >= MIN_DESTINATIONS_PER_TAG);
    }
    expect(getEligibleTag("nonsense")).toBeNull();
  });

  it("writes counts from the number it's given", () => {
    expect(countLabel(1)).toBe("1 destination");
    expect(countLabel(7)).toBe("7 destinations");
  });

  it("joins names for running text", () => {
    expect(listNames([fake("the UK", [])])).toBe("the UK");
    expect(listNames([fake("the UK", []), fake("Canada", []), fake("Australia", [])])).toBe("the UK, Canada and Australia");
  });

  it("builds hub FAQ answers from the data, so a new destination appears in them", () => {
    const withNew = [...DESTINATIONS, { ...fake("newland", ["post-study-work", "short-degree"]), name: "Newland" }];
    const faq = hubFaq(withNew);
    expect(faq.find((item) => item.question.includes("work after"))?.answer).toContain("Newland:");
    expect(faq.find((item) => item.question.includes("sooner"))?.answer).toContain("Newland");
  });
});
