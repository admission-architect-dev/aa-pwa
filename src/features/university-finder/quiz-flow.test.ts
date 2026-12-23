import { describe, expect, it, vi } from "vitest";

import { answersFrom, EMPTY_ANSWERS, firstUnansweredStep, openingStep, QUIZ_STEPS, rememberStep, savedIelts, saveThenLeave, screenAfter, screenBefore, stepForField, stepProblem, takeRememberedStep, toggleAnyCountry, toggleCountry, toggleInterest, togglePriority } from "./quiz-flow";
import type { FinderQuizView, QuizAnswers } from "./server/finder-quiz";

const full: QuizAnswers = { qualification: "fsc_alevels", result: "78%", interests: ["business"], budgetBand: "30_60_lakh", scholarshipNeed: "no", englishTest: "have_score", anyCountry: false, countries: ["GB"], priorities: ["lowest_cost"], preferredStart: "2027-09" };
const quiz = (answers: Partial<QuizAnswers>, completedAt: string | null = null): FinderQuizView => ({ ...EMPTY_ANSWERS, ...answers, completedAt });

function fakeStore() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), removeItem: (key: string) => void values.delete(key) };
}

describe("quiz choices", () => {
  it("'Not sure' clears other interests, and a subject clears 'Not sure'", () => {
    expect(toggleInterest(["business", "health"], "not_sure")).toEqual(["not_sure"]);
    expect(toggleInterest(["not_sure"], "science")).toEqual(["science"]);
    expect(toggleInterest(["business", "science"], "science")).toEqual(["business"]);
  });

  it("'Any' clears chosen countries, and a country clears 'Any'", () => {
    expect(toggleAnyCountry({ ...full, countries: ["GB", "AU"] })).toEqual({ anyCountry: true, countries: [] });
    expect(toggleCountry({ ...full, anyCountry: true, countries: [] }, "IE")).toEqual({ anyCountry: false, countries: ["IE"] });
    expect(toggleCountry(full, "GB")).toEqual({ anyCountry: false, countries: [] });
  });

  it("never keeps more than two priorities", () => {
    expect(togglePriority(["lowest_cost", "big_city"], "start_soon")).toEqual(["lowest_cost", "big_city"]);
    expect(togglePriority(["lowest_cost", "big_city"], "big_city")).toEqual(["lowest_cost"]);
  });
});

describe("quiz order", () => {
  it("starts at the first unanswered question", () => {
    expect(openingStep(null, null)).toBe("qualification");
    expect(openingStep(quiz({ qualification: "other", interests: ["health"] }), null)).toBe("budget");
    expect(firstUnansweredStep({ ...full, priorities: [] })).toBe("priorities");
    expect(firstUnansweredStep({ ...full, preferredStart: null })).toBe("start");
  });

  it("shows the cost guide only after \"Don't know\", in both directions", () => {
    const unsure = { ...full, budgetBand: "dont_know" as const };
    expect(screenAfter("budget", unsure)).toBe("costs");
    expect(screenAfter("costs", unsure)).toBe("scholarship");
    expect(screenBefore("scholarship", unsure)).toBe("costs");
    expect(screenBefore("costs", unsure)).toBe("budget");
    expect(screenAfter("budget", full)).toBe("scholarship");
    expect(screenBefore("scholarship", full)).toBe("budget");
    expect(screenBefore("qualification", full)).toBeNull();
    expect(screenAfter("start", full)).toBeNull();
  });

  it("asks for every answer except the result and priorities", () => {
    const needed = QUIZ_STEPS.filter((step) => stepProblem(step, EMPTY_ANSWERS) !== null);
    expect(needed).toEqual(QUIZ_STEPS.filter((step) => step !== "priorities"));
    expect(stepProblem("qualification", { ...EMPTY_ANSWERS, qualification: "other" })).toBeNull();
  });

  it("finds the question a server message is about", () => {
    expect(stepForField("budgetBand")).toBe("budget");
    expect(stepForField("answers.countries.0")).toBe("countries");
    expect(stepForField("something")).toBeNull();
  });
});

describe("leaving the quiz to update IELTS on the profile", () => {
  it("saves the answers first, then remembers the question, then leaves", async () => {
    const order: string[] = [];
    const left = await saveThenLeave({ save: async () => (order.push("save"), true), remember: () => void order.push("remember"), leave: () => void order.push("leave") });
    expect(left).toBe(true);
    expect(order).toEqual(["save", "remember", "leave"]);
  });

  it("stays on the question when the save fails", async () => {
    const remember = vi.fn();
    const leave = vi.fn();
    expect(await saveThenLeave({ save: async () => false, remember, leave })).toBe(false);
    expect(remember).not.toHaveBeenCalled();
    expect(leave).not.toHaveBeenCalled();
  });

  it("still leaves when the browser blocks storage", async () => {
    const leave = vi.fn();
    await saveThenLeave({ save: async () => true, remember: () => { throw new Error("blocked"); }, leave });
    expect(leave).toHaveBeenCalledOnce();
  });

  it("comes back to the same question, once, with the answers", () => {
    const store = fakeStore();
    const saved = quiz({ ...full, countries: [], priorities: [], preferredStart: null });
    rememberStep(store, "english");
    const step = takeRememberedStep(store);
    expect(step).toBe("english");
    expect(openingStep(saved, step)).toBe("english");
    expect(answersFrom(saved).englishTest).toBe("have_score");
    // Read once: the next visit opens at the first unanswered question.
    expect(openingStep(saved, takeRememberedStep(store))).toBe("countries");
  });

  it("also returns there from a finished quiz that's being edited", () => {
    expect(openingStep(quiz(full, "2026-12-20T00:00:00.000Z"), "english")).toBe("english");
  });

  it("never skips a question because of an old or unknown value", () => {
    expect(openingStep(null, "english")).toBe("qualification");
    const store = fakeStore();
    store.setItem("finder-quiz-return", "nonsense");
    expect(takeRememberedStep(store)).toBeNull();
  });
});

describe("savedIelts", () => {
  it("uses the same score as the results: overall IELTS, newest date first, undated last", () => {
    const score = (value: number, takenOn: string | null, component = "overall", exam = "IELTS") => ({ exam, component, score: value, takenOn });
    expect(savedIelts([])).toBeNull();
    expect(savedIelts([score(9, null, "reading"), score(100, null, "overall", "TOEFL")])).toBeNull();
    expect(savedIelts([score(7.5, null), score(6, "2025-01-01"), score(6.5, "2026-01-01")])).toBe(6.5);
  });
});
