import type { RateTableForCalculation } from "../types/cost.types";

export type CostSelection = {
  cityTier: string;
  /** questionKey → optionKey; every question must be answered. */
  selections: Record<string, string>;
};

export type CostCalculationProblem = { field: string; message: string };

export type CostCalculationResult =
  | { ok: true; currency: string; totalMinor: number; categories: { key: string; label: string; subtotalMinor: number }[] }
  | { ok: false; problems: CostCalculationProblem[] };

/**
 * COST-02: deterministic monthly cost. Pure, so the browser and server run the
 * same code. Whole pence only. Unknown or missing answers are reported, never skipped.
 */
export function calculateCost(table: RateTableForCalculation, input: CostSelection): CostCalculationResult {
  const problems: CostCalculationProblem[] = [];
  const validTier = table.cityTiers.some((tier) => tier.key === input.cityTier);
  if (!validTier) problems.push({ field: "cityTier", message: "Choose where you'll live" });

  const questionKeys = new Set(table.questions.map((question) => question.key));
  for (const key of Object.keys(input.selections)) {
    if (!questionKeys.has(key)) problems.push({ field: `selections.${key}`, message: "This question isn't part of the calculator" });
  }

  const subtotals = new Map<string, number>(table.categories.map((category) => [category.key, 0]));
  for (const question of table.questions) {
    const optionKey = Object.hasOwn(input.selections, question.key) ? input.selections[question.key] : undefined;
    if (optionKey === undefined) {
      problems.push({ field: `selections.${question.key}`, message: "Choose an answer" });
      continue;
    }
    const option = question.options.find((candidate) => candidate.key === optionKey);
    if (!option) {
      problems.push({ field: `selections.${question.key}`, message: "Choose one of the listed answers" });
      continue;
    }
    if (!validTier) continue;
    const amount = Object.hasOwn(option.amountsMinor, input.cityTier) ? option.amountsMinor[input.cityTier] : undefined;
    if (amount === undefined) {
      problems.push({ field: `selections.${question.key}`, message: "This answer has no rate" });
      continue;
    }
    subtotals.set(question.category, (subtotals.get(question.category) ?? 0) + amount);
  }
  if (problems.length > 0) return { ok: false, problems };

  const categories = table.categories.map((category) => ({
    key: category.key,
    label: category.label,
    subtotalMinor: subtotals.get(category.key) ?? 0,
  }));
  return { ok: true, currency: table.currency, totalMinor: categories.reduce((sum, category) => sum + category.subtotalMinor, 0), categories };
}
