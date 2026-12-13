import { describe, expect, it } from "vitest";

import { DESTINATIONS } from "./data/destinations";
import { TAG_DEFINITIONS } from "./data/tags";
import type { Destination, DestinationTag } from "./data/types";
import { countLabel, destinationTrail, destinationsWithTag, eligibleTags, getDestination, getEligibleTag, hubFaq, listNames, MIN_DESTINATIONS_PER_TAG } from "./lib";

/** Synthetic destinations: copies of real entries with only the slug, name and tags changed. */
const fake = (slug: string, tags: DestinationTag[]): Destination => ({ ...DESTINATIONS[0], slug, name: slug, tags });

describe("destination helpers", () => {
  it("finds known destinations and rejects anything else", () => {
    expect(getDestination("uk")?.title).toBe("Study in the UK");
    for (const unknown of ["germany", "atlantis", "UK", "", "constructor", "__proto__", "uk/"]) expect(getDestination(unknown)).toBeNull();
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

  it("A4: turns the low-tuition page on with Europe and France, and close-to-home once two close countries are published", () => {
    const live = DESTINATIONS.filter((destination) => destination.published);
    const eligible = () => eligibleTags().map((definition) => definition.tag);
    expect(destinationsWithTag("low-tuition").map((destination) => destination.slug)).toEqual(["europe", "france"]);
    expect(eligible()).toContain("low-tuition");
    // Malaysia, the UAE and Türkiye carry the tag but are drafts, so they don't count yet.
    expect(DESTINATIONS.filter((destination) => destination.tags.includes("close-to-home")).length).toBeGreaterThanOrEqual(2);
    expect(eligible()).not.toContain("close-to-home");
    const publish = (slug: string) => ({ ...DESTINATIONS.find((destination) => destination.slug === slug)!, published: true });
    expect(eligibleTags([...live, publish("malaysia")]).map((definition) => definition.tag)).not.toContain("close-to-home");
    expect(eligibleTags([...live, publish("malaysia"), publish("uae")]).map((definition) => definition.tag)).toContain("close-to-home");
  });

  it("puts a country's regional overview in its breadcrumb trail", () => {
    expect(destinationTrail(getDestination("france")!).map((item) => item.path)).toEqual(["/", "/study-in", "/study-in/europe", "/study-in/france"]);
    expect(destinationTrail(getDestination("uk")!).map((item) => item.path)).toEqual(["/", "/study-in", "/study-in/uk"]);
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
    const withNew = [...DESTINATIONS.filter((destination) => destination.published), { ...fake("newland", ["post-study-work", "short-degree"]), name: "Newland" }];
    const faq = hubFaq(withNew);
    expect(faq.find((item) => item.question.includes("work after"))?.answer).toContain("Newland:");
    expect(faq.find((item) => item.question.includes("sooner"))?.answer).toContain("Newland");
  });
});
