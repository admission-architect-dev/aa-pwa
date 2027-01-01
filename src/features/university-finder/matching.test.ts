import { describe, expect, it } from "vitest";

import { type MatchCourse, matchCourses, titlePatterns, titleTier, NO_GRADE_REASON, type Rates, subjectsFor, titleWordsFor, toPercent } from "./matching";

const rates: Rates = { PKR: 1, USD: 280, GBP: 355, EUR: 300, CAD: 205, AUD: 185, AED: 76, HUF: 0.78, CHF: 350, SEK: 29, NOK: 27, DKK: 43, PLN: 76, CZK: 12.9, NZD: 148, MYR: 66, TRY: 5.36 };
const weights = { academic: 40, budget: 30, ranking: 20, intake: 10 };
const course = (id: string, extra: Partial<MatchCourse> = {}): MatchCourse => ({
  id,
  name: `Course ${id}`,
  universityName: `Uni ${id}`,
  country: "GB",
  level: "masters",
  subject: "computer-science",
  tuitionMinor: 20_000_00,
  currency: "GBP",
  intakes: [9],
  minIelts: 6.5,
  minPercent: 60,
  bestRank: 150,
  ...extra,
});

describe("UNI-01 matching", () => {
  it("maps free-text majors to subjects", () => {
    expect(subjectsFor("MS in Data Science")).toEqual(["computer-science"]);
    expect(subjectsFor("BSc Computer Science and Physics")).toEqual(["computer-science", "science"]);
    expect(subjectsFor("MBA")).toEqual(["business"]);
    expect(subjectsFor("underwater basket weaving")).toEqual([]);
  });

  it("scales grades to a percentage", () => {
    expect(toPercent(3.2, "cgpa_4")).toBe(80);
    expect(toPercent(72, "percentage")).toBe(72);
  });

  it("filters on hard rules and labels Reach / Target / Safe with reasons", () => {
    const courses = [
      course("a", { minPercent: 85 }),
      course("b", { minPercent: 70 }),
      course("c", { minPercent: 60 }),
      course("d", { country: "US" }),
      course("e", { tuitionMinor: 60_000_00 }),
      course("f", { minIelts: 7.5 }),
      course("g", { level: "bachelors" }),
      course("h", { subject: "law" }),
    ];
    const input = { countries: ["GB"], level: "masters" as const, subjects: ["computer-science" as const], percent: 75, budget: { minMinor: 0, maxMinor: 10_000_000_00, currency: "PKR" as const }, ielts: 7, intakeMonth: 9 };
    const results = matchCourses(courses, input, weights, rates);
    expect(results.map((result) => result.id).sort()).toEqual(["a", "b", "c"]);
    expect(Object.fromEntries(results.map((result) => [result.id, result.fit]))).toEqual({ a: "reach", b: "target", c: "safe" });
    expect(results.every((result) => result.reasons.length > 0)).toBe(true);
  });

  it("QA #39: fit is 'unknown', never a guessed 'target', when grades can't be compared", () => {
    const base = { countries: [], level: "masters" as const, subjects: [], budget: null, ielts: null, intakeMonth: null };
    const noStudentGrade = matchCourses([course("a", { minPercent: 70 })], { ...base, percent: null }, weights, rates);
    const noRequirement = matchCourses([course("b", { minPercent: null })], { ...base, percent: 75 }, weights, rates);
    for (const [result] of [noStudentGrade, noRequirement]) {
      expect(result?.fit).toBe("unknown");
      expect(result?.reasons).toContain(NO_GRADE_REASON);
    }
  });

  it("new levels match only their own level; a missing fee isn't filtered by budget; an unmapped subject only shows with no subject filter", () => {
    const courses = [
      course("ify", { level: "foundation" }),
      course("hnd", { level: "diploma" }),
      course("ba", { level: "bachelors" }),
      course("nofee", { level: "foundation", tuitionMinor: null, currency: null }),
      course("nosubject", { level: "foundation", subject: null }),
      course("huf", { level: "foundation", tuitionMinor: 3_000_000_00, currency: "HUF" }),
    ];
    const base = { countries: [], subjects: [], percent: null, budget: null, ielts: null, intakeMonth: null };
    const foundation = matchCourses(courses, { ...base, level: "foundation" }, weights, rates).map((result) => result.id);
    expect(foundation.sort()).toEqual(["huf", "ify", "nofee", "nosubject"]);
    expect(matchCourses(courses, { ...base, level: "diploma" }, weights, rates).map((result) => result.id)).toEqual(["hnd"]);

    const budget = { minMinor: 0, maxMinor: 2_000_000_00, currency: "PKR" as const };
    const withBudget = matchCourses(courses, { ...base, level: "foundation", subjects: ["computer-science"], budget }, weights, rates);
    // 3,000,000 HUF ≈ 2,340,000 PKR is over the budget; the unknown fee stays in; no subject → left out.
    expect(withBudget.map((result) => result.id).sort()).toEqual(["nofee"]);
    // QA 17 Dec: no fee reason when the fee is unknown (the card already says "Fee not listed yet").
    expect(withBudget[0]?.reasons.some((reason) => /fee/i.test(reason))).toBe(false);
  });

  it.each([
    ["NZD", 40_000, 5_920_000],
    ["MYR", 60_000, 3_960_000],
    ["TRY", 500_000, 2_680_000],
  ] as const)("compares a %s fee with a budget in rupees", (currency, fee, pkr) => {
    const input = (maxPkr: number) => ({ countries: [], level: "masters" as const, subjects: [], percent: null, budget: { minMinor: 0, maxMinor: maxPkr * 100, currency: "PKR" as const }, ielts: null, intakeMonth: null });
    const courses = [course("abroad", { tuitionMinor: fee * 100, currency })];
    expect(matchCourses(courses, input(pkr + 1), weights, rates)).toHaveLength(1);
    expect(matchCourses(courses, input(pkr - 1), weights, rates)).toHaveLength(0);
  });

  it("treats a fee of 0 as a real fee: it fits every budget, even 0, and isn't confused with a missing one", () => {
    const courses = [course("free", { tuitionMinor: 0 }), course("missing", { tuitionMinor: null, currency: null }), course("paid", { tuitionMinor: 10_000_00 })];
    const run = (maxMinor: number) => matchCourses(courses, { countries: [], level: "masters", subjects: [], percent: null, budget: { minMinor: 0, maxMinor, currency: "PKR" }, ielts: null, intakeMonth: null }, weights, rates);
    for (const maxMinor of [0, 1_000_000_00]) {
      const found = run(maxMinor);
      // The free course scores above the unknown one: it fits the budget for certain.
      expect(found.map((match) => match.id)).toEqual(["free", "missing"]);
      expect(found[0]?.reasons).toContain("This course has no tuition fee.");
      expect(found[1]?.reasons.some((reason) => /fee|budget/i.test(reason))).toBe(false);
    }
    expect(run(100_000_000_00).find((match) => match.id === "paid")?.reasons).toContain("The yearly tuition fits your budget.");
  });

  it("acceptance: the same data and input give the same order every run", () => {
    const courses = Array.from({ length: 80 }, (_, index) => course(`c${String(index).padStart(3, "0")}`, { bestRank: (index % 7) * 50 + 10, minPercent: 50 + (index % 5) * 5 }));
    const input = { countries: [], level: "masters" as const, subjects: [], percent: 70, budget: null, ielts: null, intakeMonth: null };
    const first = matchCourses(courses, input, weights, rates).map((result) => result.id);
    for (let run = 0; run < 5; run += 1) expect(matchCourses([...courses].reverse(), input, weights, rates).map((result) => result.id)).toEqual(first);
    expect(first).toHaveLength(50);
  });
});

describe("title-first order (QA 17 Dec)", () => {
  const base = { countries: [], level: "bachelors" as const, subjects: ["computer-science" as const], percent: 60, budget: null, ielts: null, intakeMonth: null };
  const weights = { academic: 40, budget: 30, ranking: 20, intake: 10 };
  const rates = { PKR: 1, GBP: 350 } as unknown as Rates;

  it("puts titles with the typed words first, then titles with a subject word, then the rest", () => {
    const courses = [
      // The art course has the best score, so score alone would put it first.
      course("art", { name: "BA Concept Art and Experience Design", level: "bachelors", bestRank: 1, minPercent: 40 }),
      course("cs", { name: "BSc (Hons) Computer Science", level: "bachelors", bestRank: 900, minPercent: 59 }),
      course("swe", { name: "BSc Software Engineering", level: "bachelors", bestRank: 500 }),
    ];
    const order = matchCourses(courses, { ...base, titleQuery: "Computer science" }, weights, rates).map((match) => match.id);
    expect(order).toEqual(["cs", "swe", "art"]);
    // Without typed words, subject words in the title still beat the rest.
    // (Both computing titles tie on the title rule, so the higher score, swe, comes first.)
    expect(matchCourses(courses, base, weights, rates).map((match) => match.id)).toEqual(["swe", "cs", "art"]);
  });

  it("R157: reads the words to look for in a title, without degree words, short words or a plural s", () => {
    expect(titleWordsFor("MSc in Sports Journalism")).toEqual(["sport", "journalism"]);
    expect(titleWordsFor("Physiotherapy (Pre-registration)")).toEqual(["physiotherapy", "pre", "registration"]);
    expect(titleWordsFor("film film")).toEqual(["film"]);
    // Nothing to look for: too short, only a degree, or only symbols.
    expect(titleWordsFor("Masters degree in a")).toEqual([]);
    expect(titleWordsFor(".* $ (")).toEqual([]);
  });

  it("R157: with title words, keeps only titles that contain every word, whatever the subject", () => {
    const courses = [
      course("sports", { name: "BA Sports Journalism", level: "bachelors", subject: "arts" }),
      course("unmapped", { name: "Journalism with Sport", level: "bachelors", subject: null }),
      course("news", { name: "BA Journalism", level: "bachelors", subject: "arts" }),
      course("transport", { name: "Transport Journalism", level: "bachelors", subject: "arts" }),
      course("masters", { name: "MA Sports Journalism", level: "masters", subject: "arts" }),
    ];
    const order = matchCourses(courses, { ...base, subjects: [], titleQuery: "sports journalism", titleWords: ["sport", "journalism"] }, weights, rates).map((match) => match.id);
    // The exact phrase comes first; "transport" isn't "sport"; the level filter still applies.
    expect(order).toEqual(["sports", "unmapped"]);
  });

  it("treats typed text as plain words, never as a pattern", () => {
    const patterns = titlePatterns("c++ (.*) [a-z]+ computer", []);
    expect(titleTier("BSc Computer Games", patterns)).toBe(0);
    expect(titleTier("C a z computer", patterns)).toBe(2);
    expect(titlePatterns("ai", []).phrase).toBeNull();
    expect(titleTier("BSc Fine Art", titlePatterns("", ["computer-science"]))).toBe(0);
    expect(titleTier("BSc Information Technology", titlePatterns("", ["computer-science"]))).toBe(1);
  });
});
