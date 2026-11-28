import { EXAMS, type ExamKey } from "./engine.constants";

/** AI drafts for the question bank (server: ../server/ai-drafts.ts). */
export const MAX_DRAFTS = 10;

/** Essay sections and the rubrics an author can pick for them. */
export const ESSAY_RUBRICS: Record<string, readonly string[]> = {
  "IELTS:writing": ["ielts_task1", "ielts_task2"],
  "GRE:analytical_writing": ["gre_issue"],
  "LNAT:essay": ["lnat_essay"],
};

/** Listening needs recorded audio, so the AI can't draft it. */
export const draftableSections = (exam: ExamKey) => Object.keys(EXAMS[exam].sections).filter((section) => section !== "listening");
