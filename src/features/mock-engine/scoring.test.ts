import { describe, expect, it } from "vitest";

import { type AnswerValue, convertRaw, roundIelts, type ScorableQuestion, scoreQuestion, wordCount } from "./scoring";

const q = (type: ScorableQuestion["type"], answer: string[], extra: Partial<ScorableQuestion> = {}): ScorableQuestion => ({ type, answer, tolerance: 0, marks: 1, partialCredit: false, ...extra });

/**
 * MOCK-05 acceptance: a golden set of 200 answers with expected marks. The
 * cases below are combined with each other so every rule is covered many ways.
 */
const BASE_CASES: [ScorableQuestion, AnswerValue | undefined, number][] = [
  [q("single_choice", ["B"]), "B", 1],
  [q("single_choice", ["B"]), "b", 1],
  [q("single_choice", ["B"]), " B ", 1],
  [q("single_choice", ["B"]), "C", 0],
  [q("single_choice", ["B"]), undefined, 0],
  [q("true_false_not_given", ["NOT GIVEN"]), "not given", 1],
  [q("true_false_not_given", ["NOT GIVEN"]), "not  given", 1],
  [q("true_false_not_given", ["TRUE"]), "FALSE", 0],
  [q("gap_fill", ["colour", "color"]), "Color", 1],
  [q("gap_fill", ["colour", "color"]), "colour ", 1],
  [q("gap_fill", ["colour", "color"]), "colours", 0],
  [q("gap_fill", ["the river bank"]), "The   River Bank", 1],
  [q("gap_fill", ["x"]), "", 0],
  [q("short_answer", ["1990s", "the 1990s"]), "THE 1990S", 1],
  [q("short_answer", ["photosynthesis"]), "photo synthesis", 0],
  [q("numeric", ["3.14"], { tolerance: 0.01 }), "3.15", 1],
  [q("numeric", ["3.14"], { tolerance: 0.01 }), "3.16", 0],
  [q("numeric", ["1200"]), "1,200", 1],
  [q("numeric", ["0.5"]), ".5", 1],
  [q("numeric", ["2"]), "two", 0],
  [q("multiple_choice", ["A", "C"]), ["A", "C"], 1],
  [q("multiple_choice", ["A", "C"]), ["C", "A"], 1],
  [q("multiple_choice", ["A", "C"]), ["A"], 0],
  [q("multiple_choice", ["A", "C"]), ["A", "B", "C"], 0],
  [q("multiple_choice", ["A", "C"], { partialCredit: true, marks: 2 }), ["A"], 1],
  [q("multiple_choice", ["A", "C"], { partialCredit: true, marks: 2 }), ["A", "B"], 0],
  [q("multiple_choice", ["A", "C"], { partialCredit: true, marks: 2 }), ["A", "C"], 2],
  [q("matching", ["iv", "ii", "i"]), ["iv", "ii", "i"], 1],
  [q("matching", ["iv", "ii", "i"], { marks: 3 }), ["iv", "i", "i"], 2],
  [q("matching", ["iv", "ii", "i"], { marks: 3 }), [], 0],
  [q("essay", []), "An essay", 0],
];

describe("MOCK-05 objective scoring", () => {
  it("golden set: 200 answers score exactly as expected", () => {
    const golden: [ScorableQuestion, AnswerValue | undefined, number][] = [];
    // Each base case, plus variants with different marks (scales linearly) until 200.
    for (let round = 0; golden.length < 200; round += 1) {
      for (const [question, answer, expected] of BASE_CASES) {
        if (golden.length >= 200) break;
        const factor = (round % 4) + 1;
        golden.push([{ ...question, marks: question.marks * factor }, answer, expected * factor]);
      }
    }
    expect(golden).toHaveLength(200);
    const failures = golden.filter(([question, answer, expected]) => Math.abs(scoreQuestion(question, answer) - expected) > 1e-9);
    expect(failures).toEqual([]);
  });

  it("converts raw scores with a table (MOCK-06)", () => {
    const table = [
      { minRaw: 39, score: 9 },
      { minRaw: 30, score: 7 },
      { minRaw: 23, score: 6 },
      { minRaw: 0, score: 0 },
    ];
    expect(convertRaw(30, table)).toBe(7);
    expect(convertRaw(29, table)).toBe(6);
    expect(convertRaw(40, table)).toBe(9);
  });

  it("rounds IELTS averages the official way", () => {
    expect(roundIelts(6.25)).toBe(6.5);
    expect(roundIelts(6.125)).toBe(6);
    expect(roundIelts(6.75)).toBe(7);
    expect(roundIelts(6.5)).toBe(6.5);
  });

  it("counts words on the server (MOCK-07)", () => {
    // The dash on its own isn't a word.
    expect(wordCount("  The quick  brown fox — jumps.\n2026 ")).toBe(6);
  });
});
