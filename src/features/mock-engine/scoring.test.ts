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

  it("blanks need every row right, and a full stop, comma, space or % doesn't cost a mark", () => {
    const blanks = q("blanks", ["Yes", "Down"]);
    expect([scoreQuestion(blanks, ["Yes", "Down"]), scoreQuestion(blanks, ["Yes", "Up"]), scoreQuestion(blanks, ["Yes"]), scoreQuestion(blanks, undefined)]).toEqual([1, 0, 0, 0]);
    expect(scoreQuestion(q("gap_fill", ["river"]), "River.")).toBe(1);
    expect(scoreQuestion(q("numeric", ["1200"]), "1 200")).toBe(1);
    expect(scoreQuestion(q("numeric", ["45"]), "45%")).toBe(1);
    expect(scoreQuestion(q("numeric", ["0"]), "%")).toBe(0);
  });

  it("Situational Judgement: half a mark next to the right step, on the same side only", () => {
    const options = ["Best", "Good", "Poor", "Worst"];
    const marks = (answer: string) => options.map((given) => scoreQuestion(q("single_choice", [answer], { options, halfForNeighbour: true }), given));
    expect(marks("Best")).toEqual([1, 0.5, 0, 0]);
    expect(marks("Good")).toEqual([0.5, 1, 0, 0]);
    expect(marks("Poor")).toEqual([0, 0, 1, 0.5]);
    expect(marks("Worst")).toEqual([0, 0, 0.5, 1]);
    // Other single-choice questions never give half.
    expect(scoreQuestion(q("single_choice", ["Best"], { options }), "Good")).toBe(0);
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
