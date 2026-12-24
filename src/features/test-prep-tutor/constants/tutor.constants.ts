import { EXAM_LIST, type EXAMS, type ExamKey } from "@/features/mock-engine/constants/engine.constants";
import { formatPakistanTime12 } from "@/lib/time/format-date";

/**
 * KB-09 AI test-prep tutor. Same exams as the mock engine (SRD 4.8). Listening
 * is left out: the tutor writes text, not audio (IELTS Speaking has its own AI).
 * BMAT ended in 2024; UK medicine now uses UCAT.
 */
export const TUTOR_SECTIONS: { [K in ExamKey]: readonly (keyof (typeof EXAMS)[K]["sections"])[] } = {
  IELTS: ["reading", "writing"],
  GRE: ["verbal", "quantitative", "analytical_writing"],
  GMAT: ["quantitative", "verbal", "data_insights"],
  SAT: ["reading_writing", "math"],
  LNAT: ["multiple_choice", "essay"],
  UCAT: ["verbal_reasoning", "decision_making", "quantitative_reasoning", "situational_judgement"],
};

/** Sections where the tutor sets an essay task with planning tips instead of questions. */
export const WRITING_SECTIONS = new Set(["writing", "analytical_writing", "essay"]);

export const DIFFICULTIES = { easy: "Easy", medium: "Medium", hard: "Hard" } as const;
export type Difficulty = keyof typeof DIFFICULTIES;

export const MAX_PRACTICE_QUESTIONS = 5;
export const MAX_ASK_LENGTH = 1000;
export const MAX_FOCUS_LENGTH = 100;

export type TutorAllowance = {
  used: number;
  limit: number;
  premium: boolean;
  /** A product that raises the limit is on sale, so the page may mention premium. */
  premiumForSale: boolean;
  resetsAt: string;
};

/** The daily limit message (owner's wording, 24 Dec 2026), with the real limit and reset time. */
export function tutorLimitMessage({ limit, premium, premiumForSale, resetsAt }: Pick<TutorAllowance, "limit" | "premium" | "premiumForSale" | "resetsAt">): string {
  const what = `${limit}${premium ? "" : " free"} question${limit === 1 ? "" : "s"}`;
  const back = `${limit === 1 ? "It comes" : "They come"} back at ${formatPakistanTime12(new Date(resetsAt))}.`;
  return `You've used today's ${what}. ${back}${!premium && premiumForSale ? " You can get more with premium." : ""}`;
}

export function isTutorSection(exam: ExamKey, section: string): boolean {
  return (TUTOR_SECTIONS[exam] as readonly string[]).includes(section);
}

/** Opens the tutor with the exam and section already chosen. Opening it uses no question. */
export function tutorHref(exam: ExamKey, section?: string): string {
  return `/test-prep?${new URLSearchParams({ exam, ...(section && isTutorSection(exam, section) ? { section } : {}) })}`;
}

/** The choice in the page's address; anything unknown falls back to the first exam or section. */
export function tutorStart(exam: string | string[] | undefined, section: string | string[] | undefined): { exam: ExamKey; section: string } {
  const chosen = EXAM_LIST.find((key) => key === exam) ?? "IELTS";
  return { exam: chosen, section: typeof section === "string" && isTutorSection(chosen, section) ? section : (TUTOR_SECTIONS[chosen][0] as string) };
}
