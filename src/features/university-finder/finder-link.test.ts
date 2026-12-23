import { describe, expect, it } from "vitest";

import { finderHrefFor, finderLinkFilters, opensAdvancedSearch } from "./finder-link";

const OFFERED = ["GB", "US", "CA", "AU", "IE"];

describe("QA #35: finder opened pre-filtered from a link", () => {
  it("ticks the countries and level in the link", () => {
    expect(finderLinkFilters({ country: ["gb", "IE"], level: "Masters" }, OFFERED)).toEqual({ countries: ["GB", "IE"], level: "masters" });
    expect(finderLinkFilters({ country: "US" }, OFFERED)).toEqual({ countries: ["US"], level: null });
  });

  it("ignores countries the finder doesn't offer and unknown levels", () => {
    expect(finderLinkFilters({ country: ["XX", "<script>"], level: "postdoc" }, OFFERED)).toEqual({ countries: [], level: null });
    expect(finderLinkFilters({}, OFFERED)).toEqual({ countries: [], level: null });
  });

  it("builds destination links", () => {
    expect(finderHrefFor("GB")).toBe("/university-finder?country=GB");
    expect(finderHrefFor(null)).toBe("/university-finder");
  });
});

describe("opensAdvancedSearch", () => {
  it("sends links with filters straight to the form, and everything else to the quiz", () => {
    expect(opensAdvancedSearch({ country: "GB" })).toBe(true);
    expect(opensAdvancedSearch({ level: "masters" })).toBe(true);
    expect(opensAdvancedSearch({ country: ["GB", "IE"], level: "masters" })).toBe(true);
    expect(opensAdvancedSearch({ view: "advanced" })).toBe(true);
    expect(opensAdvancedSearch({})).toBe(false);
    expect(opensAdvancedSearch({ utm_source: "email" })).toBe(false);
  });
});
