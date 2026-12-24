import { describe, expect, it } from "vitest";

import { fakeAnswer, fakeExam, fakeIeltsWithListening, fakePracticeTest } from "../../../tests/fixtures/practice-test";
import { firstNumber, numberQuestions, parsePracticeTest, studentTitle } from "./practice-test-file";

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
    if (parsed.ok) expect(parsed.test.stimuli.find((stimulus) => stimulus.table)?.table?.rows[0]).toEqual(["Park", "111", "222", "333"]);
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
    expect(studentTitle("IELTS", "Any Academic practice test 1")).toBe("IELTS practice test 1: Reading, Writing and Speaking");
    expect(studentTitle("IELTS", "Any Academic practice test 1", true)).toBe("IELTS practice test 1: Listening, Reading, Writing and Speaking");
    expect(studentTitle("SAT", "Made-up SAT test 2")).toBe("SAT practice test 2");
  });

  it("numbers questions as the exam does: a matching question covers one number per prompt", () => {
    const numbered = numberQuestions([{ type: "gap_fill", prompts: [] }, { type: "matching", prompts: ["A", "B", "C"] }, { type: "gap_fill", prompts: [] }]);
    expect(numbered.map((item) => [item.number, item.count])).toEqual([[1, 1], [2, 3], [5, 1]]);
  });
});

const listeningProblems = (change: (test: ReturnType<typeof fakeIeltsWithListening>) => void) => {
  const test = fakeIeltsWithListening();
  change(test);
  const parsed = parsePracticeTest(JSON.stringify(test));
  return parsed.ok ? "" : parsed.problems.join("\n");
};

describe("an IELTS file with Listening", () => {
  it("puts Listening first, with a recording, script and skill for each part", () => {
    const parsed = parsePracticeTest(JSON.stringify(fakeIeltsWithListening()));
    if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
    const { sections, stimuli, title } = parsed.test;
    expect(title).toBe("IELTS practice test 1: Listening, Reading, Writing and Speaking");
    expect(sections.map((section) => [section.key, section.minutes])).toEqual([["listening", 30], ["reading", 60], ["writing", 60]]);
    expect(numberQuestions(sections[0]!.questions).at(-1)).toMatchObject({ number: 40, count: 1, skill: "Listening: lecture" });
    expect(stimuli.slice(0, 4).map((stimulus) => stimulus.audioName)).toEqual([1, 2, 3, 4].map((part) => `made-up-part-${part}.mp3`));
    expect(stimuli[1]?.script[1]).toEqual({ speaker: "PAUSE", text: "", seconds: 20 });
    expect(new Set(sections[1]!.questions.map((question) => question.skill))).toEqual(new Set(["Reading: True, False, Not given", "Reading: finding exact words", "Reading: matching headings", "Reading: multiple choice"]));
    // The instructions show once, above the group's first question.
    expect(sections[0]!.questions.filter((question) => question.heading)).toHaveLength(4);
  });

  it.each<[string, (test: ReturnType<typeof fakeIeltsWithListening>) => void, RegExp]>([
    ["a missing part", (test) => void test.listening.recordings.pop(), /should have four parts/],
    ["the same recording twice", (test) => void (test.listening.recordings[1]!.audioFile = "made-up-part-1.mp3"), /same audioFile twice/],
    ["a gap in the numbers", (test) => void test.listening.groups[0]!.items.splice(2, 1), /Listening question 4: n should be 3/],
    ["an impossible answer", (test) => void (test.listening.groups[1]!.items[0]!.answer = "Nowhere"), /Listening question 11: answer isn't one of the choices/],
    ["a recording that isn't an MP3", (test) => void (test.listening.recordings[0]!.audioFile = "part-1.exe"), /should be an \.mp3 file name/],
  ])("refuses %s", (_, change, message) => expect(listeningProblems(change)).toMatch(message));
});

describe("SAT, GRE, GMAT, UCAT and LNAT files", () => {
  it("accepts every question type, keeps half minutes, and shares one text between its questions", () => {
    const parsed = parsePracticeTest(JSON.stringify(fakeExam("UCAT")));
    if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
    expect(parsed.test.sections.map((section) => [section.key, section.minutes])).toEqual([["decision_making", 8.5], ["situational_judgement", 4.5]]);
    const [first, second, third, number, blanks] = parsed.test.sections[0]!.questions;
    expect([first?.type, second?.type, third?.type, number?.type, blanks?.type]).toEqual(["single_choice", "single_choice", "multiple_choice", "numeric", "blanks"]);
    expect(first?.stimulus).toBe(second?.stimulus);
    expect(number?.answer).toEqual(["1234"]);
    expect(blanks).toMatchObject({ prompts: ["Made-up row A", "Made-up row B"], rowOptions: [["Yes", "No"], ["Up", "Down"]], answer: ["Yes", "Down"] });
    expect(parsed.test.stimuli.find((stimulus) => stimulus.chart)?.chart?.values).toEqual([10, 40]);
    // Half marks belong to Situational Judgement only.
    expect(parsed.test.sections.map((section) => section.questions[0]?.halfForNeighbour)).toEqual([false, true]);
    expect(firstNumber("UCAT", [{ questionIds: ["a", "b", "c", "d", "e"] }, { questionIds: ["f"] }], 1)).toBe(6);
  });

  it("keeps the LNAT's three titles to choose from, and the GRE's one task", () => {
    const essay = (exam: "LNAT" | "GRE") => {
      const parsed = parsePracticeTest(JSON.stringify(fakeExam(exam)));
      if (!parsed.ok) throw new Error(parsed.problems.join("\n"));
      return parsed.test.sections.at(-1)!;
    };
    expect(essay("LNAT")).toMatchObject({ key: "essay", minutes: 40, questions: [{ type: "essay", rubric: "lnat_essay", options: ["Made-up title one.", "Made-up title two.", "Made-up title three."] }] });
    expect(essay("GRE")).toMatchObject({ key: "analytical_writing", questions: [{ type: "essay", rubric: "gre_issue", options: [], stem: "Made-up title one." }] });
  });

  type Exam = ReturnType<typeof fakeExam>;
  it.each<[string, (test: Exam) => void, RegExp]>([
    ["a section from another exam", (test) => void (test.sections[0]!.name = "Math"), /isn't a part of the UCAT/],
    ["a wrong question count", (test) => void (test.sections[1]!.questions = 9), /says 9, but the file has 1/],
    ["an answer that isn't a choice", (test) => void (test.questions[0]!.answer = "Purple"), /Question 1: answer should be one of the choices/],
    ["a blanks answer that isn't in its row", (test) => void (test.questions[4]!.rows![1]!.answer = "Yes"), /Question 5: rows row 2 has an answer/],
    ["a number answer given as text", (test) => void (test.questions[3]!.answer = "1234"), /Question 4: answer should be a number/],
    ["a chart with a missing value", (test) => void test.questions[3]!.chart!.values.pop(), /Question 4: chart/],
    ["a scale without four steps", (test) => void test.questions[5]!.options!.pop(), /Question 6: options should have the four steps/],
    ["a number out of order", (test) => void (test.questions[2]!.n = 9), /Question 9: n should be 3/],
    ["an essay in an exam without one", (test) => void test.essays.push({ title: "Essay", minutes: 40, choose: 1, prompts: ["x"] }), /aren't part of the UCAT/],
    ["an odd time", (test) => void (test.sections[0]!.minutes = 8.2), /whole or half minutes/],
  ])("refuses %s", (_, change, message) => {
    const test = fakeExam("UCAT");
    change(test);
    const parsed = parsePracticeTest(JSON.stringify(test));
    expect(parsed.ok ? "" : parsed.problems.join("\n")).toMatch(message);
  });
});
