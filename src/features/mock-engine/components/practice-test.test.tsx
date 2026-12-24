import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { PracticeTestPage } from "../server/practice-tests";
import { PracticeTestIntro } from "./practice-test-intro";
import { PracticeTestRunner } from "./practice-test-runner";
import type { RunningView } from "./use-test-session";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("../server/actions", () => ({}));
vi.mock("@/features/speaking-ai/server/actions", () => ({}));

const page = (overrides: Partial<PracticeTestPage> = {}): PracticeTestPage => ({ id: "form", title: "IELTS practice test 1: Reading, Writing and Speaking", label: "Beta: not yet checked by an IELTS teacher", exam: "IELTS", sections: [{ key: "reading", title: "Reading", minutes: 60, questions: 40 }, { key: "writing", title: "Writing", minutes: 60, questions: 2 }], hasSpeaking: true, attempt: null, speaking: null, ...overrides });
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

describe("the page before a beta test", () => {
  it("says the times, one attempt, AI marking and beta before anyone starts", () => {
    const text = words(renderToStaticMarkup(<PracticeTestIntro test={page()} waitingForParent={false} />));
    for (const fact of ["Beta: not yet checked by an IELTS teacher", "Reading 40 questions, 60 minutes", "Writing 2 tasks, 60 minutes", "Speaking 3 parts, 11 to 14 minutes", "There's no break", "One attempt only.", "Writing and Speaking are marked by AI", "no Listening in this test", "not an official score", "the clock keeps running", "Start Reading and Writing", "Start Speaking"]) expect(text).toContain(fact);
    expect(text).not.toMatch(/full mock/i);
  });

  it("checks the sound first when there's Listening, and shows no Speaking for the other exams", () => {
    const listening = words(renderToStaticMarkup(<PracticeTestIntro test={page({ sections: [{ key: "listening", title: "Listening", minutes: 30, questions: 40 }, ...page().sections] })} waitingForParent={false} />));
    expect(listening).toContain("Start Listening, Reading and Writing");
    expect(listening).toContain("You hear each Listening recording once.");
    expect(listening).not.toContain("no Listening in this test");
    const ucat = words(renderToStaticMarkup(<PracticeTestIntro test={page({ exam: "UCAT", title: "UCAT practice test 1", label: "Beta: not yet checked by a qualified teacher", hasSpeaking: false, sections: [{ key: "decision_making", title: "Decision Making", minutes: 8.5, questions: 12 }] })} waitingForParent={false} />));
    expect(ucat).toContain("12 questions, 8.5 minutes");
    expect(ucat).not.toMatch(/Speaking|IELTS|essay|band/);
  });

  it("blocks Speaking until a parent approves, and links to what's already started", () => {
    const waiting = renderToStaticMarkup(<PracticeTestIntro test={page()} waitingForParent />);
    expect(waiting).toMatch(/<button[^>]*disabled=""[^>]*aria-describedby="speaking-approval"/);
    const started = words(renderToStaticMarkup(<PracticeTestIntro test={page({ attempt: { attemptId: "a", status: "in_progress" }, speaking: { attemptId: "s", status: "done" } })} waitingForParent={false} />));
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
  current: { key: "reading", title: "Reading", index: 0, minutes: 60, isLast: false, deadlineAt: "2026-12-24T10:00:00Z", serverNow: "2026-12-24T09:00:00Z", questions: [], stimuli: [], answers: {}, ...current },
});

describe("the beta test screen", () => {
  it("shows one passage with its own questions, and a number for every mark", () => {
    const stimulus = { kind: "passage", paragraphs: ["Made-up text."], audio: null, intro: "", table: null, chart: null };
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
          stimuli: [{ id: "p1", kind: "data", title: "Made-up data", paragraphs: [], audio: null, intro: "", chart: null, table: { note: "", columns: ["Place", "2001"], rows: [["Park", "111"]] } }],
        })}
      />,
    );
    expect(html).toMatch(/<textarea[^>]*spellCheck="false"/i);
    expect(html).toMatch(/<textarea[^>]*autoCorrect="off"/i);
    expect(html).toMatch(/<textarea[^>]*data-gramm="false"/);
    expect(html).toMatch(/<th scope="row"[^>]*>Park<\/th>/);
  });

  const other = (current: Partial<RunningView["current"]>): RunningView => ({ ...view(current), exam: "UCAT" });
  const numbers = (html: string) => [...html.matchAll(/aria-label="((?:Question \d+|Essay)[^"]*answered)"/g)].map((match) => match[1]);

  it("the other exams show one question at a time, unless several share a text or data", () => {
    const shared = { id: "p1", kind: "data", title: "", paragraphs: ["Short made-up text."], audio: null, intro: "", table: null, chart: { title: "Made-up chart", labels: ["Left", "Right"], values: [10, 40] } };
    const html = renderToStaticMarkup(
      <PracticeTestRunner
        view={other({
          questions: [
            { ...base, id: "a", type: "single_choice", stem: "Shared one", options: ["x", "y"], number: 7 },
            { ...base, id: "b", type: "blanks", stem: "Shared two", prompts: ["Row A", "Row B"], rowOptions: [["Yes", "No"], ["Up", "Down"]], number: 8 },
            { ...base, id: "c", type: "multiple_choice", stem: "Alone", options: ["x", "y", "z"], stimulusId: null, number: 9 },
          ],
          stimuli: [shared],
          answers: { a: { value: "x", seq: 1 }, b: { value: ["Yes", ""], seq: 1 } },
        })}
      />,
    );
    // Half-filled blanks don't count as answered.
    expect(numbers(html)).toEqual(["Question 7, answered", "Question 8, not answered", "Question 9, not answered"]);
    expect(html).toContain("Shared two");
    expect(html).not.toContain("Alone");
    expect(html).toContain("Row B");
    // The chart has its values as text for a screen reader.
    expect(words(html)).toMatch(/Left : 10 Right : 40/);
  });

  it("LNAT: choose a title first, then write", () => {
    const essay = { ...base, id: "e", type: "essay" as const, stem: "Choose one question and write your essay.", options: ["Title one", "Title two"], stimulusId: null, number: 15 };
    const before = renderToStaticMarkup(<PracticeTestRunner view={other({ key: "essay", title: "Essay", questions: [essay] })} />);
    expect(before).toMatch(/<textarea[^>]*disabled/);
    expect(numbers(before)).toEqual(["Essay, not answered"]);
    const chosen = renderToStaticMarkup(<PracticeTestRunner view={other({ key: "essay", title: "Essay", questions: [essay], answers: { e: { value: ["Title two", "Made up."], seq: 1 } } })} />);
    expect(chosen).not.toMatch(/<textarea[^>]*disabled/);
    expect(numbers(chosen)).toEqual(["Essay, answered"]);
  });

  it("Listening: one Play button, with no pause, rewind or download", () => {
    const part = (id: string, state: "ready" | "started" | "played") => ({ id, kind: "audio", title: `Part 1: Made-up ${id}`, paragraphs: [], audio: { state, position: state === "started" ? 30 : 0 }, intro: "Made-up introduction.", table: null, chart: null });
    const show = (state: "ready" | "started" | "played") =>
      renderToStaticMarkup(<PracticeTestRunner view={view({ key: "listening", title: "Listening", questions: [{ ...base, id: "a", type: "gap_fill", stem: "Note", number: 1 }], stimuli: [part("p1", state)] })} />);
    expect(show("ready")).toContain("Play recording");
    expect(show("started")).toContain("Carry on listening");
    expect(show("played")).toMatch(/<button[^>]*disabled=""[^>]*>Played/);
    expect(show("ready")).not.toMatch(/<audio|Pause|Download/);
  });
});
