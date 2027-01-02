/**
 * Cost guide for "Don't know" budgets (Phase 1, step 5): typical yearly tuition per country,
 * worked out from real fees in the catalogue. No hard-coded numbers: a country with too few
 * known fees says "not enough data" and the screen says we're still collecting fees.
 * Courses with no tuition fee are counted on their own: left out, a country like Germany would look
 * dearer than it is; mixed in, the "typical" fee would be one almost nobody pays.
 */

/** Fewer known fees than this and a range would mislead. */
export const MIN_FEES_FOR_GUIDE = 20;

export type CountryCostGuide =
  | { country: string; status: "ok"; /** 10th percentile, whole PKR. */ lowPkr: number; /** Median, whole PKR. */ typicalPkr: number; /** Courses that charge tuition. */ courses: number; freeCourses: number }
  /** Enough free courses to say so, but too few that charge to give an amount. */
  | { country: string; status: "no_tuition"; courses: number; freeCourses: number }
  | { country: string; status: "not_enough_data"; courses: number };

/** Nearest-rank percentile of sorted values (p from 0 to 100). */
function percentile(sorted: readonly number[], p: number): number {
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1]!;
}

/** Rounded to the nearest 1,000 PKR: a guide, not a quote. */
const roundPkr = (value: number) => Math.round(value / 1_000) * 1_000;

export function feeRanges(fees: readonly { country: string; feePkr: number }[], countries: readonly string[], minFees = MIN_FEES_FOR_GUIDE): CountryCostGuide[] {
  const byCountry = new Map<string, number[]>();
  const free = new Map<string, number>();
  for (const { country, feePkr } of fees) {
    if (!Number.isFinite(feePkr) || feePkr < 0) continue;
    if (feePkr === 0) {
      free.set(country, (free.get(country) ?? 0) + 1);
      continue;
    }
    byCountry.set(country, [...(byCountry.get(country) ?? []), feePkr]);
  }
  return countries.map((country) => {
    const values = (byCountry.get(country) ?? []).sort((a, b) => a - b);
    const freeCourses = free.get(country) ?? 0;
    if (values.length < minFees && freeCourses >= minFees) return { country, status: "no_tuition" as const, courses: values.length, freeCourses };
    if (values.length < minFees) return { country, status: "not_enough_data" as const, courses: values.length };
    return { country, status: "ok" as const, lowPkr: roundPkr(percentile(values, 10)), typicalPkr: roundPkr(percentile(values, 50)), courses: values.length, freeCourses };
  });
}

/** "Most courses have no tuition fee" from the real share, or null when none are free. */
export function freeCoursesText({ courses, freeCourses }: { courses: number; freeCourses: number }): { text: string; count: string; /** A fifth or more: say it first. */ lead: boolean } | null {
  if (freeCourses === 0) return null;
  const share = freeCourses / (courses + freeCourses);
  const word = share > 0.5 ? "Most" : share >= 0.2 ? "Many" : "Some";
  const number = (value: number) => value.toLocaleString("en-GB", { maximumFractionDigits: 0 });
  return { text: freeCourses === 1 ? "One course has no tuition fee" : `${word} courses have no tuition fee`, count: `${number(freeCourses)} of the ${number(courses + freeCourses)} we have fees for`, lead: share >= 0.2 };
}
