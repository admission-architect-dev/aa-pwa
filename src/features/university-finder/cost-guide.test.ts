import { describe, expect, it } from "vitest";

import { feeRanges, MIN_FEES_FOR_GUIDE } from "./cost-guide";

describe("cost guide for 'Don't know' budgets (Phase 1, step 5)", () => {
  it("gives a low (10th percentile) to typical (median) range from real fees, rounded to 1,000 PKR", () => {
    const fees = Array.from({ length: 100 }, (_, index) => ({ country: "GB", feePkr: (index + 1) * 100_000 + 123 }));
    expect(feeRanges(fees, ["GB"])).toEqual([{ country: "GB", status: "ok", lowPkr: 1_000_000, typicalPkr: 5_000_000, courses: 100 }]);
  });

  it("says not enough data below the minimum, and for countries with no fees at all", () => {
    const few = Array.from({ length: MIN_FEES_FOR_GUIDE - 1 }, () => ({ country: "CA", feePkr: 4_000_000 }));
    expect(feeRanges(few, ["CA", "AU"])).toEqual([
      { country: "CA", status: "not_enough_data", courses: MIN_FEES_FOR_GUIDE - 1 },
      { country: "AU", status: "not_enough_data", courses: 0 },
    ]);
  });

  it("ignores zero or broken fees and keeps the finder's country order", () => {
    const fees = [...Array.from({ length: 20 }, () => ({ country: "US", feePkr: 9_000_000 })), { country: "US", feePkr: 0 }, { country: "US", feePkr: Number.NaN }];
    expect(feeRanges(fees, ["GB", "US"]).map((guide) => [guide.country, guide.status, guide.courses])).toEqual([
      ["GB", "not_enough_data", 0],
      ["US", "ok", 20],
    ]);
  });
});
