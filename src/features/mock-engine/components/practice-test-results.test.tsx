import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { BetaResult, ResultView } from "../server/grading";
import { PracticeTestResults } from "./practice-test-results";

const beta = (overrides: Partial<BetaResult> = {}): BetaResult => ({
  formId: "form",
  exam: "GRE",
  label: null,
  score: 1.5,
  outOf: 5,
  sections: [{ key: "verbal", title: "Verbal Reasoning", score: 1.5, outOf: 5, groups: [{ source: null, questions: [{ numbers: "1", stem: "Made-up question?", explanation: "Made-up reason.", parts: [{ number: 1, prompt: null, yours: "Red", correct: "Blue", mark: "wrong" }] }] }] }],
  skills: [{ skill: "Made-up pairs", section: "verbal", score: 0, outOf: 2 }, { skill: "Made-up reading", section: "verbal", score: 3, outOf: 3 }],
  hasSpeaking: false,
  ...overrides,
});
const essay = { stem: "Made-up title.", text: "Made-up words.", words: 2, status: "queued", waiting: null, score: null, criteria: [] } as unknown as ResultView["essays"][number];
const result = (essays: ResultView["essays"] = []) => ({ attemptId: "attempt", title: "GRE practice test 1", essays }) as unknown as ResultView;
const html = (test: BetaResult, essays?: ResultView["essays"]) => renderToStaticMarkup(<PracticeTestResults result={result(essays)} beta={test} />);
const words = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("a practice test's results", () => {
  it("shows marks, the weakest skill with a tutor link, explanations, the study plan and official practice", () => {
    const markup = html(beta());
    const text = words(markup);
    for (const part of ["1.5 out of 5", "not an official score", "can't predict your real score", "Practise these first", "✗ Not correct · You: Red · Answer: Blue", "Made-up reason.", "GRE: 8-week self-study plan", "ETS POWERPREP"]) expect(text).toContain(part);
    expect(markup).toContain('href="/test-prep?exam=GRE&amp;section=verbal"');
    expect(markup.match(/Practise this with the AI tutor/g)).toHaveLength(1);
    expect(text).not.toMatch(/percentile|full mock/i);
  });

  it("Listening has no tutor link, and Speaking links to Speaking practice", () => {
    const markup = html(beta({ exam: "IELTS", hasSpeaking: true, skills: [{ skill: "Made-up notes", section: "listening", score: 0, outOf: 2 }] }));
    expect(markup).not.toContain("/test-prep");
    expect(markup).toContain('href="/speaking"');
  });

  it("says plainly when an essay is empty, being marked or waiting for our AI limit", () => {
    expect(words(html(beta(), [{ ...essay, words: 0, text: "" }]))).toContain("You left this empty");
    expect(words(html(beta(), [essay]))).toContain("This usually takes a few minutes");
    expect(words(html(beta(), [{ ...essay, waiting: "limit" }]))).toContain("We've reached our limit for AI marking for now. Your essay is saved");
    expect(words(html(beta(), [{ ...essay, status: "done", score: 4 } as typeof essay]))).toContain("AI estimate (beta)");
  });
});
