import { describe, expect, it } from "vitest";

import type { QuizAnswers } from "./server/finder-quiz";
import { percentFromResult, quizToSearch } from "./quiz-to-search";

const answers = (extra: Partial<QuizAnswers> = {}): QuizAnswers => ({
  qualification: "fsc_alevels",
  result: "78%",
  interests: ["computers_tech"],
  budgetBand: "30_60_lakh",
  scholarshipNeed: "no",
  englishTest: "not_yet",
  anyCountry: false,
  countries: ["GB"],
  priorities: [],
  preferredStart: "2027-09",
  ...extra,
});

describe("quiz answers → finder search (Phase 1, step 2)", () => {
  it("maps each qualification to levels; Other means no level filter", () => {
    const undergraduate = ["bachelors", "integrated_masters", "foundation", "diploma"];
    expect(quizToSearch(answers({ qualification: "matric_olevels" })).levels).toEqual(undergraduate);
    expect(quizToSearch(answers({ qualification: "fsc_alevels" })).levels).toEqual(undergraduate);
    expect(quizToSearch(answers({ qualification: "bachelors" })).levels).toEqual(["masters"]);
    expect(quizToSearch(answers({ qualification: "other" })).levels).toEqual([]);
    // Direct entry and foundation-year courses both stay in (no entry-route guess before Phase 3).
    expect(quizToSearch(answers()).entryRoutes).toEqual([]);
  });

  it("maps each budget band to a PKR range in paisa; Don't know means no budget filter", () => {
    const budget = (band: QuizAnswers["budgetBand"]) => quizToSearch(answers({ budgetBand: band })).budget;
    expect(budget("under_30_lakh")).toEqual({ currency: "PKR", minMinor: 0, maxMinor: 3_000_000_00 });
    expect(budget("30_60_lakh")).toEqual({ currency: "PKR", minMinor: 3_000_000_00, maxMinor: 6_000_000_00 });
    expect(budget("60_lakh_1_crore")).toEqual({ currency: "PKR", minMinor: 6_000_000_00, maxMinor: 10_000_000_00 });
    expect(budget("over_1_crore")).toEqual({ currency: "PKR", minMinor: 10_000_000_00, maxMinor: null });
    expect(budget("dont_know")).toBeNull();
  });

  it("maps interests to subjects; Not sure means every subject", () => {
    expect(quizToSearch(answers({ interests: ["computers_tech", "law_politics"] })).subjects).toEqual(["computer-science", "law", "social"]);
    expect(quizToSearch(answers({ interests: ["not_sure"] })).subjects).toEqual([]);
  });

  it("uses the picked countries, or every country for Any", () => {
    expect(quizToSearch(answers({ countries: ["GB", "CA"] })).countries).toEqual(["GB", "CA"]);
    expect(quizToSearch(answers({ anyCountry: true, countries: [] })).countries).toEqual([]);
  });

  it("turns priorities into sort and filter hints, first one wins", () => {
    expect(quizToSearch(answers()).sort).toBe("best_fit");
    expect(quizToSearch(answers({ priorities: ["lowest_cost", "shorter_course"] })).sort).toBe("lowest_fee");
    expect(quizToSearch(answers({ priorities: ["big_city", "shorter_course"] })).sort).toBe("shortest");
    expect(quizToSearch(answers({ priorities: ["placement_year"] }))).toMatchObject({ sort: "best_fit", placementYearOnly: true });
    expect(quizToSearch(answers({ priorities: ["work_rights", "start_soon"] }))).toMatchObject({ sort: "best_fit", placementYearOnly: false });
  });

  it("maps the preferred start to an intake month", () => {
    expect(quizToSearch(answers({ preferredStart: "2027-09" })).intakeMonth).toBe(9);
    expect(quizToSearch(answers({ preferredStart: "2028-01" })).intakeMonth).toBe(1);
    expect(quizToSearch(answers({ preferredStart: "not_sure" })).intakeMonth).toBeNull();
  });

  it("reads a plain percentage only, never guesses from grades", () => {
    expect(percentFromResult("78%")).toBe(78);
    expect(percentFromResult(" 78.5 % ")).toBe(78.5);
    expect(percentFromResult("78")).toBe(78);
    for (const text of ["AAB", "3.5/4", "A*AA", "120", "", null, "78% overall"]) expect(percentFromResult(text), String(text)).toBeNull();
  });

  it("is deterministic: the same answers always give the same search", () => {
    const input = answers({ interests: ["art_design", "business"], priorities: ["placement_year", "lowest_cost"] });
    expect(quizToSearch(input)).toEqual(quizToSearch(structuredClone(input)));
    expect(quizToSearch(answers({ qualification: null, budgetBand: null, preferredStart: null, interests: [] }))).toMatchObject({ levels: [], budget: null, intakeMonth: null, subjects: [] });
  });
});
