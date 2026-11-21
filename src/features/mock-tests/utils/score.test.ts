import { describe, expect, it } from "vitest";

import { normaliseAnswer, scoreAttempt, type ScorableItem } from "./score";

const items: ScorableItem[] = [
  { id: "a", type: "gap_fill", accepted: ["colour", "color"] },
  { id: "b", type: "true_false_not_given", accepted: ["Not Given"] },
  { id: "c", type: "single_choice", accepted: ["B"] },
  { id: "d", type: "gap_fill", accepted: ["city centre"] },
];

describe("scoreAttempt", () => {
  it("MOCK-05 scores case, spacing and variants", () => {
    expect(normaliseAnswer("  City \t  CENTRE ")).toBe("city centre");
    const score = scoreAttempt(items, { a: " COLOR ", b: "not given", c: "b", d: "city   centre" });
    expect(score.correct).toBe(4);
    expect(score.total).toBe(4);
  });

  it("MOCK-05 blank and unknown answers score zero", () => {
    const score = scoreAttempt(items, { a: "   ", b: "True", stranger: "colour" });
    expect(score.correct).toBe(0);
    expect(score.total).toBe(4);
  });

  it("MOCK-05 scoring groups results by type", () => {
    const score = scoreAttempt(items, { a: "colour", c: "A" });
    expect(score.byType).toEqual({
      true_false_not_given: { correct: 0, total: 1 },
      single_choice: { correct: 0, total: 1 },
      gap_fill: { correct: 1, total: 2 },
    });
  });
});
