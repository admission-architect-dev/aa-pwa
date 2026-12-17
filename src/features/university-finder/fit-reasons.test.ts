import { describe, expect, it } from "vitest";

import { fitReasons, type ReasonCourse, type ReasonStudent } from "./fit-reasons";

const course = (extra: Partial<ReasonCourse> = {}): ReasonCourse => ({ minPercent: 60, minIelts: 6, feePkr: 5_000_000, features: [], entryRoute: "direct", ...extra });
const student = (extra: Partial<ReasonStudent> = {}): ReasonStudent => ({ percent: 78, ielts: 6.5, budgetMaxPkr: 6_000_000, ...extra });
const results = (reasons: ReturnType<typeof fitReasons>) => reasons.map((reason) => `${reason.type}:${reason.result}`);

describe("Why this fits you (Phase 1, step 4)", () => {
  it("✔ when the student meets grades, budget and IELTS, with the values compared", () => {
    const reasons = fitReasons(course(), student());
    expect(results(reasons)).toEqual(["grades:met", "budget:met", "english:met"]);
    expect(reasons[0]).toEqual({ type: "grades", result: "met", values: { studentPercent: 78, minimumPercent: 60 } });
    expect(reasons[1]).toEqual({ type: "budget", result: "met", values: { feePkr: 5_000_000, budgetMaxPkr: 6_000_000, compares: "tuition_only", budgetIncludesLiving: true } });
  });

  it("⚠ when close or missing on the student's side, ✖ when not met", () => {
    expect(results(fitReasons(course({ minPercent: 80 }), student()))).toContain("grades:close");
    expect(results(fitReasons(course({ minPercent: 90 }), student()))).toContain("grades:not_met");
    expect(results(fitReasons(course(), student({ ielts: null })))).toContain("english:missing");
    expect(results(fitReasons(course({ minIelts: 7 }), student()))).toContain("english:not_met");
    expect(results(fitReasons(course({ feePkr: 7_000_000 }), student()))).toContain("budget:not_met");
    expect(results(fitReasons(course(), student({ percent: null })))).toContain("grades:missing");
  });

  it("says unknown when the course value is missing, never guesses", () => {
    expect(results(fitReasons(course({ minPercent: null, minIelts: null, feePkr: null }), student()))).toEqual(["grades:unknown", "budget:unknown", "english:unknown"]);
  });

  it("R145: the budget reason says it compares tuition only, because the quiz budget also has to cover living costs", () => {
    for (const feePkr of [5_000_000, 7_000_000, null]) {
      const budget = fitReasons(course({ feePkr }), student()).find((reason) => reason.type === "budget");
      expect(budget?.values).toMatchObject({ compares: "tuition_only", budgetIncludesLiving: true });
    }
  });

  it("no budget reason when the student chose Don't know", () => {
    expect(results(fitReasons(course(), student({ budgetMaxPkr: null })))).toEqual(["grades:met", "english:met"]);
  });

  it("adds placement year and foundation route from our data, at most 4 reasons", () => {
    const reasons = fitReasons(course({ features: ["Sandwich year"], entryRoute: "includes_foundation" }), student());
    expect(reasons).toHaveLength(4);
    expect(results(fitReasons(course({ features: ["Placement year option"], entryRoute: "foundation_available" }), student({ budgetMaxPkr: null })))).toEqual([
      "grades:met",
      "english:met",
      "placement_year:feature",
      "foundation_route:feature",
    ]);
  });
});
