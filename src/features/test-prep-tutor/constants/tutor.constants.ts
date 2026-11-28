import { EXAMS, type ExamKey } from "@/features/mock-engine/constants/engine.constants";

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

export function isTutorSection(exam: ExamKey, section: string): boolean {
  return (TUTOR_SECTIONS[exam] as readonly string[]).includes(section);
}
