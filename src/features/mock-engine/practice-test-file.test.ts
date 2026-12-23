import { describe, expect, it } from "vitest";

import { fakeAnswer, fakePracticeTest } from "../../../tests/fixtures/practice-test";
import { numberQuestions, parsePracticeTest, studentTitle } from "./practice-test-file";

type Fake = ReturnType<typeof fakePracticeTest>;

function problemsAfter(change: (test: Fake) => void): string[] {
  const test = fakePracticeTest();
  change(test);
  const parsed = parsePracticeTest(JSON.stringify(test));
  return parsed.ok ? [] : parsed.problems;
}

describe("the uploaded practice test file", () => {
  it("accepts a complete test and turns table numbers into text", () => {
    const parsed = parsePracticeTest(JSON.stringify(fakePracticeTest()));
    expect(parsed).toMatchObject({ ok: true });
    if (parsed.ok) expect(parsed.test.writing.tasks[0]?.data?.rows[0]).toEqual(["Park", "111", "222", "333"]);
  });

  it.each<[string, (test: Fake) => void, RegExp]>([
    ["a gap in the numbers", (test) => void test.reading.questions.splice(4, 1), /question 6: number should start at 5/i],
    ["too few questions", (test) => void test.reading.questions.pop(), /should run from 1 to 40/],
    ["marks that don't match", (test) => void (test.reading.questions[13]!.marks = 6), /question 14-20: marks should be 7/i],
    ["an answer that isn't a choice", (test) => void (test.reading.questions[0]!.answer = ["MAYBE"]), /question 1: answer should be one of the choices/i],
    ["a missing matching answer", (test) => void test.reading.questions[13]!.answer.pop(), /question 14-20: answer should have 7 answers/i],
    ["mixed TRUE and YES buttons", (test) => void (test.reading.questions[0]!.options = ["TRUE", "NO", "NOT GIVEN"]), /question 1: options should be/i],
    ["a passage that doesn't exist", (test) => void (test.reading.questions[33]!.passage = 4), /passage doesn't match/],
    ["no explanation", (test) => void (test.reading.questions[2]!.explanation = " "), /question 3: explanation is empty/i],
    ["a table row of the wrong length", (test) => void test.writing.tasks[0]!.data!.rows[0]!.pop(), /row that doesn't match the columns/],
    ["no Speaking Part 3", (test) => void test.speaking.pop(), /no Part 3/],
    ["a different Reading time", (test) => void (test.reading.minutes = 45), /must be 60/],
    ["a field we don't know", (test) => void Object.assign(test, { surprise: true }), /unrecognized/i],
  ])("refuses %s and says where", (_, change, message) => {
    const problems = problemsAfter(change);
    expect(problems.join("\n")).toMatch(message);
    // The message helps, without quoting the file.
    expect(problems.join("\n")).not.toContain(fakeAnswer(4));
  });

  it("refuses something that isn't JSON", () => {
    expect(parsePracticeTest("hello")).toEqual({ ok: false, problems: ["This isn't a valid JSON file."] });
  });

  it("names the test for students without calling it a full mock", () => {
    expect(studentTitle("Any Academic practice test 1")).toBe("IELTS practice test 1: Reading, Writing and Speaking");
  });

  it("numbers questions as the exam does: a matching question covers one number per prompt", () => {
    const numbered = numberQuestions([{ type: "gap_fill", prompts: [] }, { type: "matching", prompts: ["A", "B", "C"] }, { type: "gap_fill", prompts: [] }]);
    expect(numbered.map((item) => [item.number, item.count])).toEqual([[1, 1], [2, 3], [5, 1]]);
  });
});
