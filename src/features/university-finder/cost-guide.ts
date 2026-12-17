/**
 * Cost guide for "Don't know" budgets (Phase 1, step 5): typical yearly tuition per country,
 * worked out from real fees in the catalogue. No hard-coded numbers: a country with too few
 * known fees says "not enough data" and the screen says we're still collecting fees.
 */

/** Fewer known fees than this and a range would mislead. */
export const MIN_FEES_FOR_GUIDE = 20;

export type CountryCostGuide =
  | { country: string; status: "ok"; /** 10th percentile, whole PKR. */ lowPkr: number; /** Median, whole PKR. */ typicalPkr: number; courses: number }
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
  for (const { country, feePkr } of fees) {
    if (!Number.isFinite(feePkr) || feePkr <= 0) continue;
    byCountry.set(country, [...(byCountry.get(country) ?? []), feePkr]);
  }
  return countries.map((country) => {
    const values = (byCountry.get(country) ?? []).sort((a, b) => a - b);
    if (values.length < minFees) return { country, status: "not_enough_data" as const, courses: values.length };
    return { country, status: "ok" as const, lowPkr: roundPkr(percentile(values, 10)), typicalPkr: roundPkr(percentile(values, 50)), courses: values.length };
  });
}
