/**
 * "Find my right fit" quiz choices (Shah's Phase 1 guide, 17 Dec 2026). Keys are stored;
 * labels are what students see. Changing a label never needs a data change.
 */
export const QUIZ_QUALIFICATIONS = {
  matric_olevels: "Matric / O-Levels",
  fsc_alevels: "FSc / ICS / A-Levels",
  bachelors: "Bachelor's",
  other: "Other",
} as const;
export type QuizQualification = keyof typeof QUIZ_QUALIFICATIONS;

export const QUIZ_INTERESTS = {
  computers_tech: "Computers & tech",
  business: "Business",
  health: "Health",
  engineering: "Engineering",
  art_design: "Art & design",
  law_politics: "Law & politics",
  science: "Science",
  not_sure: "Not sure",
} as const;
export type QuizInterest = keyof typeof QUIZ_INTERESTS;

/** Per year, in PKR, including living costs. */
export const QUIZ_BUDGET_BANDS = {
  under_30_lakh: "Under 30 lakh",
  "30_60_lakh": "30–60 lakh",
  "60_lakh_1_crore": "60 lakh–1 crore",
  over_1_crore: "Over 1 crore",
  dont_know: "Don't know",
} as const;
export type QuizBudgetBand = keyof typeof QUIZ_BUDGET_BANDS;

export const QUIZ_SCHOLARSHIP_NEEDS = { yes: "Yes", nice_to_have: "Nice to have", no: "No" } as const;
export type QuizScholarshipNeed = keyof typeof QUIZ_SCHOLARSHIP_NEEDS;

/** "have_score": the score itself is the existing IELTS test score on the profile. */
export const QUIZ_ENGLISH_TESTS = { have_score: "Have a score", not_yet: "Not yet", planning: "Planning" } as const;
export type QuizEnglishTest = keyof typeof QUIZ_ENGLISH_TESTS;

export const QUIZ_PRIORITIES = {
  lowest_cost: "Lowest cost",
  shorter_course: "Shorter course",
  placement_year: "Placement year",
  work_rights: "Work rights after study",
  big_city: "Big city",
  start_soon: "Start soon",
} as const;
export type QuizPriority = keyof typeof QUIZ_PRIORITIES;
export const MAX_QUIZ_PRIORITIES = 2;

export const QUIZ_STARTS = { "2027-09": "Sept 2027", "2028-01": "Jan 2028", not_sure: "Not sure" } as const;
export type QuizStart = keyof typeof QUIZ_STARTS;

export const MAX_QUIZ_RESULT_LENGTH = 60;

/** Stored on the profile (all optional: old profiles have none of it). */
export type FinderQuizRecord = {
  qualification: QuizQualification | null;
  /** Percentage or grades, exactly as the student typed them. */
  result: string | null;
  interests: QuizInterest[];
  budgetBand: QuizBudgetBand | null;
  scholarshipNeed: QuizScholarshipNeed | null;
  englishTest: QuizEnglishTest | null;
  /** true = "Any" (then `countries` is empty). */
  anyCountry: boolean;
  countries: string[];
  priorities: QuizPriority[];
  preferredStart: QuizStart | null;
  /** Set from the app clock when the quiz is first finished. */
  completedAt: Date | null;
  updatedAt: Date;
};
