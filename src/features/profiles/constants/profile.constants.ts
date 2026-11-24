/** PROF-02 choices. Labels are what students see. */
export const CURRENT_LEVELS = {
  high_school: "High school / O levels",
  a_levels: "A levels / intermediate",
  diploma: "Diploma",
  bachelors: "Bachelor's degree",
  masters: "Master's degree",
  phd: "PhD",
  working: "Working professional",
} as const;
export type CurrentLevel = keyof typeof CURRENT_LEVELS;

export const TARGET_LEVELS = { bachelors: "Bachelor's", masters: "Master's", phd: "PhD" } as const;
export type TargetLevel = keyof typeof TARGET_LEVELS;

/** Grading systems with the range their score must fall in (PROF-02). */
export const GRADING_SYSTEMS = {
  cgpa_4: { label: "CGPA out of 4.0", min: 0, max: 4 },
  cgpa_5: { label: "CGPA out of 5.0", min: 0, max: 5 },
  cgpa_10: { label: "CGPA out of 10", min: 0, max: 10 },
  percentage: { label: "Percentage", min: 0, max: 100 },
} as const;
export type GradingSystem = keyof typeof GRADING_SYSTEMS;

export const INTAKE_TERMS = { spring: "Spring (Jan–Apr)", summer: "Summer (May–Aug)", fall: "Autumn / fall (Sep–Dec)" } as const;
export type IntakeTerm = keyof typeof INTAKE_TERMS;

export const LANGUAGES = { en: "English", ur: "Urdu" } as const;
export type Language = keyof typeof LANGUAGES;

export const BUDGET_CURRENCIES = ["PKR", "USD", "GBP"] as const;

export const MAX_MAJORS = 3;
export const MAX_TARGET_COUNTRIES = 10;
export const INTAKE_YEARS_AHEAD = 3;

/**
 * PROF-02 official score ranges. `step` is the smallest allowed increment.
 * Each exam lists its components; "overall" is the total or band.
 */
type Range = { min: number; max: number; step: number };

export const EXAMS = {
  IELTS: {
    label: "IELTS",
    components: {
      overall: { min: 0, max: 9, step: 0.5 },
      listening: { min: 0, max: 9, step: 0.5 },
      reading: { min: 0, max: 9, step: 0.5 },
      writing: { min: 0, max: 9, step: 0.5 },
      speaking: { min: 0, max: 9, step: 0.5 },
    },
  },
  TOEFL: {
    label: "TOEFL iBT",
    components: {
      overall: { min: 0, max: 120, step: 1 },
      reading: { min: 0, max: 30, step: 1 },
      listening: { min: 0, max: 30, step: 1 },
      speaking: { min: 0, max: 30, step: 1 },
      writing: { min: 0, max: 30, step: 1 },
    },
  },
  PTE: {
    label: "PTE Academic",
    components: {
      overall: { min: 10, max: 90, step: 1 },
      listening: { min: 10, max: 90, step: 1 },
      reading: { min: 10, max: 90, step: 1 },
      speaking: { min: 10, max: 90, step: 1 },
      writing: { min: 10, max: 90, step: 1 },
    },
  },
  SAT: {
    label: "SAT",
    components: {
      overall: { min: 400, max: 1600, step: 10 },
      reading_writing: { min: 200, max: 800, step: 10 },
      math: { min: 200, max: 800, step: 10 },
    },
  },
  GRE: {
    label: "GRE",
    components: {
      overall: { min: 260, max: 340, step: 1 },
      verbal: { min: 130, max: 170, step: 1 },
      quantitative: { min: 130, max: 170, step: 1 },
      analytical_writing: { min: 0, max: 6, step: 0.5 },
    },
  },
  GMAT: {
    label: "GMAT Focus",
    components: {
      overall: { min: 205, max: 805, step: 10 },
      quantitative: { min: 60, max: 90, step: 1 },
      verbal: { min: 60, max: 90, step: 1 },
      data_insights: { min: 60, max: 90, step: 1 },
    },
  },
  LNAT: {
    label: "LNAT",
    components: { overall: { min: 0, max: 42, step: 1 } },
  },
  UCAT: {
    label: "UCAT",
    components: {
      overall: { min: 900, max: 2700, step: 10 },
      verbal_reasoning: { min: 300, max: 900, step: 10 },
      decision_making: { min: 300, max: 900, step: 10 },
      quantitative_reasoning: { min: 300, max: 900, step: 10 },
      situational_judgement: { min: 1, max: 4, step: 1 },
    },
  },
} as const satisfies Record<string, { label: string; components: Record<string, Range> }>;

export type Exam = keyof typeof EXAMS;
export const EXAM_KEYS = Object.keys(EXAMS) as [Exam, ...Exam[]];

/** PROF-03: verified is set only by an Admin after checking an official report. */
export const SCORE_SOURCES = ["self_reported", "mock", "verified"] as const;
export type ScoreSource = (typeof SCORE_SOURCES)[number];
export const SCORE_SOURCE_LABELS: Record<ScoreSource, string> = {
  self_reported: "Self-reported",
  mock: "Mock test estimate",
  verified: "Verified by our team",
};

/** Checks a score against its exam's official range. Returns an error message or null. */
export function scoreProblem(exam: Exam, component: string, score: number): string | null {
  const components: Record<string, Range> = EXAMS[exam].components;
  const range = components[component];
  if (!range) return `${EXAMS[exam].label} has no "${component}" score`;
  if (score < range.min || score > range.max) return `${EXAMS[exam].label} ${component.replace(/_/g, " ")} must be between ${range.min} and ${range.max}`;
  const steps = (score - range.min) / range.step;
  if (Math.abs(steps - Math.round(steps)) > 1e-9) return `${EXAMS[exam].label} ${component.replace(/_/g, " ")} goes up in steps of ${range.step}`;
  return null;
}

/**
 * PROF-04: profile completeness weights (configuration). They add up to 100.
 */
export const COMPLETENESS_WEIGHTS = {
  phone: 5,
  city: 5,
  timeZone: 5,
  photo: 5,
  currentLevel: 10,
  institution: 5,
  grade: 10,
  targetLevel: 10,
  targetCountries: 10,
  majors: 10,
  intake: 10,
  budget: 10,
  testScore: 5,
} as const;
