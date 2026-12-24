/**
 * SRD 4.8 mock test engine: one architecture for every exam. The Phase 0 free
 * IELTS sample (src/features/mock-tests) keeps running separately.
 */
export const EXAMS = {
  IELTS: { label: "IELTS Academic", sections: { listening: "Listening", reading: "Reading", writing: "Writing" } },
  GRE: { label: "GRE", sections: { verbal: "Verbal Reasoning", quantitative: "Quantitative Reasoning", analytical_writing: "Analytical Writing" } },
  GMAT: { label: "GMAT Focus", sections: { quantitative: "Quantitative Reasoning", verbal: "Verbal Reasoning", data_insights: "Data Insights" } },
  SAT: { label: "SAT", sections: { reading_writing: "Reading and Writing", math: "Math" } },
  LNAT: { label: "LNAT", sections: { multiple_choice: "Multiple choice", essay: "Essay" } },
  UCAT: { label: "UCAT", sections: { verbal_reasoning: "Verbal Reasoning", decision_making: "Decision Making", quantitative_reasoning: "Quantitative Reasoning", situational_judgement: "Situational Judgement" } },
} as const;
export type ExamKey = keyof typeof EXAMS;
export const EXAM_LIST = Object.keys(EXAMS) as [ExamKey, ...ExamKey[]];

export function sectionLabel(exam: ExamKey, section: string): string {
  const sections: Record<string, string> = EXAMS[exam].sections;
  return sections[section] ?? section;
}

/** SRD 4.8 item types (speaking prompts live in the Speaking AI module). */
export const QUESTION_TYPES = {
  single_choice: "Single choice",
  multiple_choice: "Multiple choice (choose all that apply)",
  true_false_not_given: "True / False / Not given",
  gap_fill: "Gap fill",
  short_answer: "Short answer",
  matching: "Matching",
  numeric: "Numeric entry",
  blanks: "Several choices (every part must be right)",
  essay: "Essay",
} as const;
export type QuestionType = keyof typeof QUESTION_TYPES;
export const QUESTION_TYPE_LIST = Object.keys(QUESTION_TYPES) as [QuestionType, ...QuestionType[]];

/** MOCK-01 authoring workflow. */
export const QUESTION_STATUSES = ["draft", "in_review", "live", "retired"] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

/** MOCK-14: every item says where it came from. */
export const ORIGINS = { in_house: "Written in-house", licensed: "Licensed", ai_reviewed: "AI-generated, then human-reviewed", ai_unreviewed: "AI-written, not yet checked by a teacher" } as const;
export type Origin = keyof typeof ORIGINS;
export const ORIGIN_LIST = Object.keys(ORIGINS) as [Origin, ...Origin[]];
/** What an author can choose. Unchecked AI content only comes in with an uploaded beta test (owner, 24 Dec 2026). */
export const AUTHOR_ORIGIN_LIST = ["in_house", "licensed", "ai_reviewed"] as const satisfies readonly Origin[];

/** Shown to students wherever an uploaded test appears, until an Admin marks it as checked. */
export function betaLabel(exam: ExamKey): string {
  return `Beta: not yet checked by ${exam === "IELTS" ? "an IELTS" : "a qualified"} teacher`;
}

/** What the Admin sees on an uploaded test. */
export const CHECK_LABELS = { unchecked: "AI-written, not yet checked by a teacher", checked: "AI-written, checked by a teacher" } as const;

export const FORM_MODES = { full: "Full mock", practice: "Practice set" } as const;
export type FormMode = keyof typeof FORM_MODES;

export const ATTEMPT_STATUSES = ["in_progress", "grading", "completed"] as const;
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

/** MOCK-09 integrity signals (shown to staff, never used to block). */
export const INTEGRITY_TYPES = { tab_hidden: "Left the test tab", paste: "Pasted into an essay", fast_answers: "Answered unusually fast", multiple_sessions: "Open in more than one session" } as const;
export type IntegrityType = keyof typeof INTEGRITY_TYPES;

/** MOCK-03: network grace after a section deadline. */
export const SAVE_GRACE_MS = 5_000;
/** MOCK-09: answers quicker than this (seconds per objective item) are flagged. */
export const FAST_ANSWER_SECONDS = 3;
/** MOCK-10: the same question at most this many times per day in practice mode. */
export const PRACTICE_REPEATS_PER_DAY = 3;
export const PRACTICE_STARTS_PER_HOUR = 20;
export const MAX_ESSAY_CHARS = 20_000;
export const MAX_TEXT_ANSWER = 200;
/** A chosen option, which can be a whole sentence. */
export const MAX_CHOICE_ANSWER = 600;
/** Listening: how often a recording may be asked for before it starts, and again to carry on after it started. */
export const AUDIO_TRIES = 5;
/** MOCK-07: AI tries per essay before it goes to a human. */
export const ESSAY_AI_TRIES = 3;
