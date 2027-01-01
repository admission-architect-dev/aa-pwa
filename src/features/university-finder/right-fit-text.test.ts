import { describe, expect, it } from "vitest";

import { EMPTY_DRAFT, emptyResults, filtersFromDraft, lakhs, MISSING_DETAILS_TEXT, NO_PERCENTAGE_TEXT, noRatingsText, openingGroup, placementYearIsOn, reasonsHeading, reasonText } from "./right-fit-text";

describe("reasonText", () => {
  it("says a met budget is tuition only (R145)", () => {
    const values = { feePkr: 4_500_000, budgetMaxPkr: 6_000_000, compares: "tuition_only" as const, budgetIncludesLiving: true as const };
    expect(reasonText({ type: "budget", result: "met", values })).toBe("Tuition fits your budget (living costs not included)");
  });

  it("says there is no tuition fee when it is 0, and not when it is missing", () => {
    const text = (feePkr: number | null, result: "met" | "unknown") => reasonText({ type: "budget", result, values: { feePkr, budgetMaxPkr: 6_000_000, compares: "tuition_only", budgetIncludesLiving: true } });
    expect(text(0, "met")).toBe("No tuition fee to pay (living costs not included)");
    expect(text(null, "unknown")).toBe("We don't have this course's fee yet");
  });

  it("says when a detail is missing on our side, with no number", () => {
    const unknown = [
      reasonText({ type: "grades", result: "unknown", values: { studentPercent: 78, minimumPercent: null } }),
      reasonText({ type: "english", result: "unknown", values: { requiredIelts: null, studentIelts: 7 } }),
      reasonText({ type: "budget", result: "unknown", values: { feePkr: null, budgetMaxPkr: 6_000_000, compares: "tuition_only", budgetIncludesLiving: true } }),
    ];
    for (const text of unknown) {
      expect(text).toMatch(/^We don't have/);
      expect(text).not.toMatch(/\d/);
    }
  });

  it("never prints 'null' for a missing student value", () => {
    expect(reasonText({ type: "grades", result: "missing", values: { studentPercent: null, minimumPercent: 65 } })).not.toContain("null");
    expect(reasonText({ type: "english", result: "missing", values: { requiredIelts: 6.5, studentIelts: null } })).not.toContain("null");
  });
});

describe("reasonsHeading", () => {
  it("says 'Why this fits you' only when every reason is met or a course feature", () => {
    expect(reasonsHeading([{ result: "met" }])).toBe("Why this fits you");
    expect(reasonsHeading([{ result: "feature" }])).toBe("Why this fits you");
    expect(reasonsHeading([{ result: "met" }, { result: "feature" }])).toBe("Why this fits you");
  });

  it.each(["close", "missing", "not_met", "unknown"] as const)("says 'How you match' when any reason is %s", (result) => {
    expect(reasonsHeading([{ result }])).toBe("How you match");
    expect(reasonsHeading([{ result: "met" }, { result: "feature" }, { result }])).toBe("How you match");
  });
});

describe("no rated courses", () => {
  const none = { rated: 0, unrated: 12 };

  it("opens \"Can't rate yet\" first only when it's the only tab with courses", () => {
    expect(openingGroup(none)).toBe("unrated");
    expect(openingGroup({ rated: 3, unrated: 12 })).toBe("rated");
    expect(openingGroup({ rated: 0, unrated: 0 })).toBe("rated");
  });

  it("says we need a percentage when there's none, including letter grades", () => {
    expect(noRatingsText(none, null, false)).toBe(NO_PERCENTAGE_TEXT);
    expect(noRatingsText(none, "AAB", false)).toBe(NO_PERCENTAGE_TEXT);
    expect(noRatingsText(none, "AAB", true)).toBe(NO_PERCENTAGE_TEXT);
  });

  it("says we're missing course details when there is a percentage", () => {
    expect(noRatingsText(none, "78%", false)).toBe(MISSING_DETAILS_TEXT);
    // With filters on, the filters may be the reason, so the empty message explains instead.
    expect(noRatingsText(none, "78%", true)).toBeNull();
    expect(noRatingsText({ rated: 1, unrated: 12 }, "AAB", false)).toBeNull();
  });

  it("never blames the student or tells them to convert grades", () => {
    for (const text of [NO_PERCENTAGE_TEXT, MISSING_DETAILS_TEXT]) expect(text).not.toMatch(/you didn't|you haven't|your fault|convert|work out|calculate/i);
  });
});

describe("empty results", () => {
  it("offers to clear the city when nothing matches it", () => {
    const empty = emptyResults("rated", { rated: 0, unrated: 0 }, { city: "Manchestr" });
    expect(empty.text).toContain("“Manchestr”");
    expect(empty).toMatchObject({ clearCity: true, clearFilters: true, otherGroup: false });
  });

  it("doesn't blame the city's spelling when another filter is on too", () => {
    const empty = emptyResults("rated", { rated: 0, unrated: 0 }, { city: "Manchester", maxYears: 1 });
    expect(empty.text).toContain("match your other filters");
    expect(empty.text).not.toContain("Check the city name");
    expect(empty).toMatchObject({ clearCity: true, clearFilters: true });
  });

  it("offers to clear filters, or the other tab, or editing answers", () => {
    expect(emptyResults("rated", { rated: 0, unrated: 0 }, { maxYears: 1 })).toMatchObject({ clearCity: false, clearFilters: true, editAnswers: false });
    expect(emptyResults("rated", { rated: 0, unrated: 5 }, { fit: "safe" })).toMatchObject({ clearFilters: true, otherGroup: true });
    expect(emptyResults("rated", { rated: 0, unrated: 0 }, {})).toMatchObject({ clearFilters: false, editAnswers: true });
  });
});

describe("filters", () => {
  it("sends only what was chosen", () => {
    expect(filtersFromDraft(EMPTY_DRAFT)).toEqual({ filters: {}, errors: {} });
    expect(filtersFromDraft({ city: " Leeds ", maxYears: "3", placementYear: true, foundationYear: "no", feeMin: "", feeMax: "6,000,000", fit: "target" }).filters).toEqual({
      city: "Leeds",
      maxYears: 3,
      placementYear: true,
      foundationYear: false,
      feeMaxPkr: 6_000_000,
      fit: "target",
    });
  });

  it("explains fees it can't use", () => {
    expect(filtersFromDraft({ ...EMPTY_DRAFT, feeMin: "60 lakh" }).errors.feeMin).toBeDefined();
    expect(filtersFromDraft({ ...EMPTY_DRAFT, feeMin: "900", feeMax: "100" }).errors.feeMax).toBeDefined();
  });

  it("knows when the placement year answer is filtering the results", () => {
    expect(placementYearIsOn({ priorities: ["placement_year"] })).toBe(true);
    expect(placementYearIsOn({ priorities: ["big_city"] })).toBe(false);
  });

  it("writes rupees the way the budget bands do", () => {
    expect(lakhs(5_200_000)).toBe("PKR 52 lakh");
    expect(lakhs(12_500_000)).toBe("PKR 1.3 crore");
    expect(lakhs(85_000)).toBe("PKR 85,000");
  });
});
