/**
 * "Why this fits you" (Phase 1, step 4). Reasons come only from comparing our data with the
 * student's; a missing course value is "unknown", a missing student value is "missing". They are
 * structured (type, result, values) so the wording lives on the front end.
 */
import { type EntryRoute, FOUNDATION_ROUTES, PLACEMENT_FEATURE } from "./constants/university.constants";

/** ✔ met · ⚠ close or missing on the student's side · ✖ not met · ? unknown on the course's side · feature: a course feature. */
export type ReasonResult = "met" | "close" | "missing" | "not_met" | "unknown" | "feature";

export type FitReason =
  | { type: "grades"; result: Exclude<ReasonResult, "feature">; values: { studentPercent: number | null; minimumPercent: number | null } }
  | {
      type: "budget";
      result: "met" | "not_met" | "unknown";
      /**
       * R145: the quiz budget is per year *including living costs*, but we only know tuition, so
       * "met" means tuition alone fits under the whole budget. The screen must say so; we never
       * guess a living cost.
       */
      values: { feePkr: number | null; budgetMaxPkr: number; compares: "tuition_only"; budgetIncludesLiving: true };
    }
  | { type: "english"; result: "met" | "missing" | "not_met" | "unknown"; values: { requiredIelts: number | null; studentIelts: number | null } }
  | { type: "placement_year"; result: "feature"; values: Record<string, never> }
  | { type: "foundation_route"; result: "feature"; values: { entryRoute: EntryRoute } };

/** A grade this many points under the minimum is "close" (⚠) rather than "not met" (✖). */
export const CLOSE_GRADE_POINTS = 5;
export const MAX_REASONS = 4;

export type ReasonCourse = { minPercent: number | null; minIelts: number | null; /** Whole PKR, or null when the fee isn't known. */ feePkr: number | null; features: readonly string[]; entryRoute: EntryRoute | null };
export type ReasonStudent = { percent: number | null; ielts: number | null; /** Whole PKR, or null for no budget ("Don't know"). */ budgetMaxPkr: number | null };

export function fitReasons(course: ReasonCourse, student: ReasonStudent): FitReason[] {
  const reasons: FitReason[] = [];

  const grades = { studentPercent: student.percent, minimumPercent: course.minPercent };
  if (course.minPercent === null) reasons.push({ type: "grades", result: "unknown", values: grades });
  else if (student.percent === null) reasons.push({ type: "grades", result: "missing", values: grades });
  else {
    const margin = student.percent - course.minPercent;
    reasons.push({ type: "grades", result: margin >= 0 ? "met" : margin >= -CLOSE_GRADE_POINTS ? "close" : "not_met", values: grades });
  }

  if (student.budgetMaxPkr !== null) {
    const values = { feePkr: course.feePkr, budgetMaxPkr: student.budgetMaxPkr, compares: "tuition_only" as const, budgetIncludesLiving: true as const };
    reasons.push({ type: "budget", result: course.feePkr === null ? "unknown" : course.feePkr <= student.budgetMaxPkr ? "met" : "not_met", values });
  }

  const english = { requiredIelts: course.minIelts, studentIelts: student.ielts };
  if (course.minIelts === null) reasons.push({ type: "english", result: "unknown", values: english });
  else if (student.ielts === null) reasons.push({ type: "english", result: "missing", values: english });
  else reasons.push({ type: "english", result: student.ielts >= course.minIelts ? "met" : "not_met", values: english });

  if (course.features.some((feature) => PLACEMENT_FEATURE.test(feature))) reasons.push({ type: "placement_year", result: "feature", values: {} });
  if (course.entryRoute && (FOUNDATION_ROUTES as readonly string[]).includes(course.entryRoute)) reasons.push({ type: "foundation_route", result: "feature", values: { entryRoute: course.entryRoute } });

  return reasons.slice(0, MAX_REASONS);
}
