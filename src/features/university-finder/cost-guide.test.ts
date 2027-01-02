import { describe, expect, it } from "vitest";

import { feeRanges, freeCoursesText, MIN_FEES_FOR_GUIDE } from "./cost-guide";

describe("cost guide for 'Don't know' budgets (Phase 1, step 5)", () => {
  it("gives a low (10th percentile) to typical (median) range from real fees, rounded to 1,000 PKR", () => {
    const fees = Array.from({ length: 100 }, (_, index) => ({ country: "GB", feePkr: (index + 1) * 100_000 + 123 }));
    expect(feeRanges(fees, ["GB"])).toEqual([{ country: "GB", status: "ok", lowPkr: 1_000_000, typicalPkr: 5_000_000, courses: 100, freeCourses: 0 }]);
  });

  it("says not enough data below the minimum, and for countries with no fees at all", () => {
    const few = Array.from({ length: MIN_FEES_FOR_GUIDE - 1 }, () => ({ country: "CA", feePkr: 4_000_000 }));
    expect(feeRanges(few, ["CA", "AU"])).toEqual([
      { country: "CA", status: "not_enough_data", courses: MIN_FEES_FOR_GUIDE - 1 },
      { country: "AU", status: "not_enough_data", courses: 0 },
    ]);
  });

  it("keeps free courses out of the amounts, ignores broken fees and keeps the finder's country order", () => {
    const fees = [...Array.from({ length: 20 }, () => ({ country: "US", feePkr: 9_000_000 })), { country: "US", feePkr: 0 }, { country: "US", feePkr: Number.NaN }];
    expect(feeRanges(fees, ["GB", "US"]).map((guide) => [guide.country, guide.status, guide.courses])).toEqual([
      ["GB", "not_enough_data", 0],
      ["US", "ok", 20],
    ]);
  });

  const many = (country: string, count: number, feePkr: number) => Array.from({ length: count }, () => ({ country, feePkr }));

  it("counts free courses apart from the fees others charge", () => {
    expect(feeRanges([...many("DE", 30, 0), ...many("DE", 20, 2_000_000)], ["DE"])).toEqual([{ country: "DE", status: "ok", lowPkr: 2_000_000, typicalPkr: 2_000_000, courses: 20, freeCourses: 30 }]);
  });

  it("says no tuition, with no amount, when too few courses charge; a handful of free ones isn't enough", () => {
    expect(feeRanges([...many("DE", 20, 0), ...many("DE", 3, 2_000_000)], ["DE"])).toEqual([{ country: "DE", status: "no_tuition", courses: 3, freeCourses: 20 }]);
    expect(feeRanges(many("DE", 5, 0), ["DE"])).toEqual([{ country: "DE", status: "not_enough_data", courses: 0 }]);
  });

  it("picks Most, Many or Some from the real share", () => {
    const words = (courses: number, freeCourses: number) => freeCoursesText({ courses, freeCourses });
    expect(words(20, 30)).toEqual({ text: "Most courses have no tuition fee", count: "30 of the 50 we have fees for", lead: true });
    expect(words(50, 50)).toMatchObject({ text: "Many courses have no tuition fee", lead: true });
    expect(words(80, 20)).toMatchObject({ text: "Many courses have no tuition fee", lead: true });
    expect(words(81, 19)).toMatchObject({ text: "Some courses have no tuition fee", lead: false });
    expect(words(25, 1)).toMatchObject({ text: "One course has no tuition fee", lead: false });
    expect(words(100, 0)).toBeNull();
  });
});
