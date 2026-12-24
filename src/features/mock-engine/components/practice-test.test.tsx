import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { PracticeTestPage } from "../server/practice-tests";
import { PracticeTestIntro } from "./practice-test-intro";
import { PracticeTestRunner } from "./practice-test-runner";
import type { RunningView } from "./use-test-session";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("../server/actions", () => ({}));
vi.mock("@/features/speaking-ai/server/actions", () => ({}));

const page = (overrides: Partial<PracticeTestPage> = {}): PracticeTestPage => ({ id: "form", title: "IELTS practice test 1: Reading, Writing and Speaking", label: "Beta: not yet checked by an IELTS teacher", minutes: { reading: 60, writing: 60 }, exam: null, speaking: null, ...overrides });
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("the page before a beta test", () => {
  it("says the times, one attempt, AI marking and beta before anyone starts", () => {
    const text = words(renderToStaticMarkup(<PracticeTestIntro test={page()} waitingForParent={false} />));
    for (const fact of ["Beta: not yet checked by an IELTS teacher", "Reading: 60 minutes", "Writing: 60 minutes, straight after Reading", "Speaking: 11 to 14 minutes", "One attempt only.", "Writing and Speaking are marked by AI", "the clock keeps running", "Start Reading and Writing", "Start Speaking"]) expect(text).toContain(fact);
    expect(text).not.toMatch(/full mock/i);
  });

  it("blocks Speaking until a parent approves, and links to what's already started", () => {
    const waiting = renderToStaticMarkup(<PracticeTestIntro test={page()} waitingForParent />);
    expect(waiting).toMatch(/<button[^>]*disabled=""[^>]*aria-describedby="speaking-approval"/);
    const started = words(renderToStaticMarkup(<PracticeTestIntro test={page({ exam: { attemptId: "a", status: "in_progress" }, speaking: { attemptId: "s", status: "done" } })} waitingForParent={false} />));
    expect(started).toContain("Resume: the clock is running");
    expect(started).toContain("See your results");
    expect(started).not.toContain("Start Speaking");
  });
});

const base = { heading: "", rowOptions: [], options: [], prompts: [], stimulusId: "p1", minWords: null, count: 1 };
const view = (current: Partial<RunningView["current"]>): RunningView => ({
  attemptId: "attempt",
  title: "Test",
  exam: "IELTS",
  mode: "full",
  beta: true,
  label: null,
  formId: "form",
  status: "in_progress",
  sections: [],
  current: { key: "reading", title: "Reading", index: 0, isLast: false, deadlineAt: "2026-12-24T10:00:00Z", serverNow: "2026-12-24T09:00:00Z", questions: [], stimuli: [], answers: {}, ...current },
});

describe("the beta test screen", () => {
  it("shows one passage with its own questions, and a number for every mark", () => {
    const stimulus = { kind: "passage", paragraphs: ["Made-up text."], hasAudio: false, intro: "", table: null, chart: null };
    const html = renderToStaticMarkup(
      <PracticeTestRunner
        view={view({
          questions: [
            { ...base, id: "a", type: "true_false_not_given", stem: "Statement", options: ["YES", "NO", "NOT GIVEN"], number: 1 },
            { ...base, id: "b", type: "matching", stem: "Match", options: ["x", "y"], prompts: ["A", "B", "C"], stimulusId: "p2", number: 2, count: 3 },
          ],
          stimuli: [{ ...stimulus, id: "p1", title: "First passage" }, { ...stimulus, id: "p2", title: "Second passage" }],
          answers: { a: { value: "NO", seq: 1 }, b: { value: ["x", "", ""], seq: 1 } },
        })}
      />,
    );
    expect([...html.matchAll(/aria-label="(Question \d+, [a-z ]+)"/g)].map((match) => match[1])).toEqual(["Question 1, answered", "Question 2, answered", "Question 3, not answered", "Question 4, not answered"]);
    expect(html).toContain("First passage");
    expect(html).not.toContain("Second passage");
    expect(html).not.toContain(">TRUE<");
    expect(html).toContain('role="timer"');
  });

  it("gives Writing no spelling or grammar help, and Task 1 data as a table", () => {
    const html = renderToStaticMarkup(
      <PracticeTestRunner
        view={view({
          key: "writing",
          title: "Writing",
          isLast: true,
          questions: [{ ...base, id: "w", type: "essay", stem: "Task", number: 1, minWords: 150 }],
          stimuli: [{ id: "p1", kind: "data", title: "Made-up data", paragraphs: [], hasAudio: false, intro: "", chart: null, table: { note: "", columns: ["Place", "2001"], rows: [["Park", "111"]] } }],
        })}
      />,
    );
    expect(html).toMatch(/<textarea[^>]*spellCheck="false"/i);
    expect(html).toMatch(/<textarea[^>]*autoCorrect="off"/i);
    expect(html).toMatch(/<textarea[^>]*data-gramm="false"/);
    expect(html).toMatch(/<th scope="row"[^>]*>Park<\/th>/);
  });
});
