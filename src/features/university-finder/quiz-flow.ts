/**
 * "Find my right fit" quiz: the order of the questions and what each choice does to the answers.
 * Pure, so the rules can be tested without a browser. The server checks everything again
 * (server/finder-quiz.ts); labels come from finder-quiz.constants.ts.
 */
import { MAX_QUIZ_PRIORITIES, type QuizInterest, type QuizPriority } from "@/features/profiles/constants/finder-quiz.constants";

import type { FinderQuizView, QuizAnswers } from "./server/finder-quiz";

export const QUIZ_STEPS = ["qualification", "interests", "budget", "scholarship", "english", "countries", "priorities", "start"] as const;
export type QuizStep = (typeof QUIZ_STEPS)[number];
/** The cost guide sits between budget and scholarship; it isn't a question of its own. */
export type QuizScreen = QuizStep | "costs";

export const QUIZ_QUESTIONS: Record<QuizStep, string> = {
  qualification: "What are you studying now, or what did you finish last?",
  interests: "What do you enjoy?",
  budget: "Roughly how much can your family spend each year, including living costs?",
  scholarship: "Do you need a scholarship?",
  english: "Have you taken an English test?",
  countries: "Which countries are you open to?",
  priorities: `What matters most to you? Pick up to ${MAX_QUIZ_PRIORITIES}`,
  start: "When do you want to start?",
};

export const EMPTY_ANSWERS: QuizAnswers = {
  qualification: null,
  result: null,
  interests: [],
  budgetBand: null,
  scholarshipNeed: null,
  englishTest: null,
  anyCountry: false,
  countries: [],
  priorities: [],
  preferredStart: null,
};

/** The saved quiz without its read-only date, ready to edit and send back. */
export function answersFrom(quiz: FinderQuizView | null): QuizAnswers {
  if (!quiz) return EMPTY_ANSWERS;
  return {
    qualification: quiz.qualification,
    result: quiz.result,
    interests: quiz.interests,
    budgetBand: quiz.budgetBand,
    scholarshipNeed: quiz.scholarshipNeed,
    englishTest: quiz.englishTest,
    anyCountry: quiz.anyCountry,
    countries: quiz.countries,
    priorities: quiz.priorities,
    preferredStart: quiz.preferredStart,
  };
}

/** What's missing on a question, in words, or null when the student can go on. Results and priorities are optional. */
export function stepProblem(step: QuizStep, answers: QuizAnswers): string | null {
  switch (step) {
    case "qualification":
      return answers.qualification ? null : "Choose one to go on.";
    case "interests":
      return answers.interests.length > 0 ? null : "Pick at least one to go on.";
    case "budget":
      return answers.budgetBand ? null : "Choose one to go on.";
    case "scholarship":
      return answers.scholarshipNeed ? null : "Choose one to go on.";
    case "english":
      return answers.englishTest ? null : "Choose one to go on.";
    case "countries":
      return answers.anyCountry || answers.countries.length > 0 ? null : "Pick at least one to go on.";
    case "priorities":
      return null;
    case "start":
      return answers.preferredStart ? null : "Choose one to go on.";
  }
}

/** Where an unfinished quiz starts: the first question without an answer. */
export function firstUnansweredStep(answers: QuizAnswers): QuizStep {
  return QUIZ_STEPS.find((step) => stepProblem(step, answers) !== null || (step === "priorities" && answers.priorities.length === 0)) ?? "start";
}

/**
 * Where the quiz opens. `returnTo` is the question the student left to update their profile; it's
 * used only when they could have reached it, so a stale value never skips a question.
 */
export function openingStep(quiz: FinderQuizView | null, returnTo: QuizStep | null): QuizStep {
  if (quiz?.completedAt) return returnTo ?? QUIZ_STEPS[0];
  const first = firstUnansweredStep(answersFrom(quiz));
  return returnTo && QUIZ_STEPS.indexOf(returnTo) <= QUIZ_STEPS.indexOf(first) ? returnTo : first;
}

/** null after the last question. */
export function screenAfter(screen: QuizScreen, answers: QuizAnswers): QuizScreen | null {
  if (screen === "budget" && answers.budgetBand === "dont_know") return "costs";
  if (screen === "costs") return "scholarship";
  return QUIZ_STEPS[QUIZ_STEPS.indexOf(screen) + 1] ?? null;
}

/** null before the first question. */
export function screenBefore(screen: QuizScreen, answers: QuizAnswers): QuizScreen | null {
  if (screen === "costs") return "budget";
  if (screen === "scholarship" && answers.budgetBand === "dont_know") return "costs";
  return QUIZ_STEPS[QUIZ_STEPS.indexOf(screen) - 1] ?? null;
}

const without = <T>(list: readonly T[], item: T) => list.filter((entry) => entry !== item);

/** "Not sure" clears the other interests, and picking a subject clears "Not sure". */
export function toggleInterest(interests: readonly QuizInterest[], interest: QuizInterest): QuizInterest[] {
  if (interests.includes(interest)) return without(interests, interest);
  return interest === "not_sure" ? ["not_sure"] : [...without(interests, "not_sure"), interest];
}

/** Picking a country clears "Any". */
export function toggleCountry(answers: QuizAnswers, country: string): Pick<QuizAnswers, "anyCountry" | "countries"> {
  return { anyCountry: false, countries: answers.countries.includes(country) ? without(answers.countries, country) : [...answers.countries, country] };
}

/** "Any" clears the chosen countries. */
export function toggleAnyCountry(answers: QuizAnswers): Pick<QuizAnswers, "anyCountry" | "countries"> {
  return { anyCountry: !answers.anyCountry, countries: [] };
}

/** At most two: a third pick changes nothing. */
export function togglePriority(priorities: readonly QuizPriority[], priority: QuizPriority): QuizPriority[] {
  if (priorities.includes(priority)) return without(priorities, priority);
  return priorities.length >= MAX_QUIZ_PRIORITIES ? [...priorities] : [...priorities, priority];
}

/** The question a server message is about, so the student can be taken to it. */
export function stepForField(field: string | null | undefined): QuizStep | null {
  const steps: Record<string, QuizStep> = {
    qualification: "qualification",
    result: "qualification",
    interests: "interests",
    budgetBand: "budget",
    scholarshipNeed: "scholarship",
    englishTest: "english",
    anyCountry: "countries",
    countries: "countries",
    priorities: "priorities",
    preferredStart: "start",
  };
  return steps[(field ?? "").replace(/^answers\./, "").split(".")[0] ?? ""] ?? null;
}

type Score = { exam: string; component: string; score: number; takenOn: string | null };

/** The IELTS score the results use: the newest test date first, undated scores last (server/right-fit.ts). */
export function savedIelts(scores: readonly Score[]): number | null {
  const overall = scores.filter((score) => score.exam === "IELTS" && score.component === "overall");
  return overall.sort((a, b) => (b.takenOn ?? "").localeCompare(a.takenOn ?? ""))[0]?.score ?? null;
}

// ─── Leaving to update the profile ─────────────────────────────────────────

const RETURN_KEY = "finder-quiz-return";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Only the question's name is kept, in this tab. The answers themselves are saved on the server. */
export function rememberStep(store: Store, step: QuizStep): void {
  store.setItem(RETURN_KEY, step);
}

/** Reads the remembered question once. */
export function takeRememberedStep(store: Store): QuizStep | null {
  const step = store.getItem(RETURN_KEY);
  if (step) store.removeItem(RETURN_KEY);
  return QUIZ_STEPS.find((known) => known === step) ?? null;
}

/** Saves first, and only then remembers the question and leaves. A failed save keeps the student where they are. */
export async function saveThenLeave({ save, remember, leave }: { save: () => Promise<boolean>; remember: () => void; leave: () => void }): Promise<boolean> {
  if (!(await save())) return false;
  try {
    remember();
  } catch {
    // Storage can be blocked. The answers are saved, so the quiz still opens at the first unanswered question.
  }
  leave();
  return true;
}
