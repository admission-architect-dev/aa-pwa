/**
 * "Find my right fit", Phase 1 step 2: quiz answers → finder search settings.
 * Every rule lives here so it's easy to change. Pure and deterministic: the same answers
 * always give the same search. Nothing is guessed: an answer we can't use means "no filter".
 */
import type { QuizAnswers } from "./server/finder-quiz";
import type { Level } from "./constants/university.constants";
import type { SubjectKey } from "./matching";

export type QuizSort = "best_fit" | "lowest_fee" | "shortest";

export type QuizSearch = {
  /** Empty = every level. */
  levels: Level[];
  /** Empty = every entry route (direct and foundation-year courses both included for now). */
  entryRoutes: [];
  /** Empty = every country that has courses. */
  countries: string[];
  /** Empty = every subject. */
  subjects: SubjectKey[];
  /** Yearly budget in PKR; null = no budget filter. */
  budget: { currency: "PKR"; minMinor: number; maxMinor: number | null } | null;
  /** Student's result as a percentage when they typed one (e.g. "78%"); null otherwise. */
  percent: number | null;
  intakeMonth: number | null;
  sort: QuizSort;
  placementYearOnly: boolean;
};

/** Matric / FSc / A-Levels → undergraduate options; a Bachelor's → Master's. "Other" → no level filter. */
export const LEVELS_FOR_QUALIFICATION: Record<NonNullable<QuizAnswers["qualification"]>, Level[]> = {
  matric_olevels: ["bachelors", "integrated_masters", "foundation", "diploma"],
  fsc_alevels: ["bachelors", "integrated_masters", "foundation", "diploma"],
  bachelors: ["masters"],
  other: [],
};

const LAKH = 100_000;
/**
 * Band edges in PKR (per year, including living). "Over 1 crore" has no ceiling; "Don't know" no filter.
 * R145: courses only have a tuition fee, so the ceiling is compared with tuition alone, and the
 * budget reason says so ("tuition_only"). Only the ceiling filters; cheaper courses always show.
 */
export const BUDGET_FOR_BAND: Record<NonNullable<QuizAnswers["budgetBand"]>, { min: number; max: number | null } | null> = {
  under_30_lakh: { min: 0, max: 30 * LAKH },
  "30_60_lakh": { min: 30 * LAKH, max: 60 * LAKH },
  "60_lakh_1_crore": { min: 60 * LAKH, max: 100 * LAKH },
  over_1_crore: { min: 100 * LAKH, max: null },
  dont_know: null,
};

/** Quiz interests → finder subjects. "Not sure" → every subject. */
export const SUBJECTS_FOR_INTEREST: Record<QuizAnswers["interests"][number], SubjectKey[]> = {
  computers_tech: ["computer-science"],
  business: ["business"],
  health: ["medicine"],
  engineering: ["engineering"],
  art_design: ["arts", "architecture"],
  law_politics: ["law", "social"],
  science: ["science"],
  not_sure: [],
};

/** Priorities that set the order. Placement year is a filter; work rights, big city and start soon have no data yet. */
export const SORT_FOR_PRIORITY: Partial<Record<QuizAnswers["priorities"][number], QuizSort>> = { lowest_cost: "lowest_fee", shorter_course: "shortest" };

export const INTAKE_FOR_START: Record<NonNullable<QuizAnswers["preferredStart"]>, number | null> = { "2027-09": 9, "2028-01": 1, not_sure: null };

/** A plain percentage only ("78", "78%", "78.5 %"). Grades like "AAB" or a CGPA aren't converted (never guessed). */
export function percentFromResult(result: string | null): number | null {
  const match = /^\s*(\d{1,3}(?:\.\d+)?)\s*%?\s*$/.exec(result ?? "");
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 0 && value <= 100 ? value : null;
}

export function quizToSearch(answers: QuizAnswers): QuizSearch {
  const band = answers.budgetBand ? BUDGET_FOR_BAND[answers.budgetBand] : null;
  const subjects = [...new Set(answers.interests.flatMap((interest) => SUBJECTS_FOR_INTEREST[interest]))];
  // Priorities in the student's order: the first one that maps to a sort wins.
  const first = answers.priorities.find((priority) => priority in SORT_FOR_PRIORITY);
  const sort: QuizSort = first ? SORT_FOR_PRIORITY[first]! : "best_fit";
  return {
    levels: answers.qualification ? [...LEVELS_FOR_QUALIFICATION[answers.qualification]] : [],
    entryRoutes: [],
    countries: answers.anyCountry ? [] : [...answers.countries],
    subjects: answers.interests.includes("not_sure") ? [] : subjects,
    budget: band ? { currency: "PKR", minMinor: band.min * 100, maxMinor: band.max === null ? null : band.max * 100 } : null,
    percent: percentFromResult(answers.result),
    intakeMonth: answers.preferredStart ? INTAKE_FOR_START[answers.preferredStart] : null,
    sort,
    placementYearOnly: answers.priorities.includes("placement_year"),
  };
}
