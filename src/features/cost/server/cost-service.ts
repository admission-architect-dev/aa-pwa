import "server-only";

import type { GuardDefinition } from "@/lib/access/guard";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { Clock } from "@/lib/time/clock";
import { MINUTE_MS } from "@/lib/time/clock";

import { calculateCostSchema } from "../schemas/cost.schema";
import type { CostOptionsView, CostResultView } from "../types/cost.types";
import { calculateCost } from "../utils/calculate-cost";
import { type CostRateTable, CostRateTableModel } from "./cost-rate-table.model";

export type PublishedCostTable = CostRateTable & { version: number; effectiveFrom: Date };

/**
 * COST-01: the highest version whose effective date has arrived, or null. Highest
 * version rather than latest date, so a correction isn't undone when an older
 * scheduled version's date arrives.
 */
export async function findActiveTable(country: string, clock: Clock): Promise<PublishedCostTable | null> {
  const table = await CostRateTableModel.findOne({ country, status: "published", effectiveFrom: op({ $lte: clock.now() }) })
    .sort({ version: -1 })
    .lean();
  if (!table || table.version === null || table.effectiveFrom === null) return null;
  return { ...table, version: table.version, effectiveFrom: table.effectiveFrom };
}

/** Plain, serialisable rates for the public calculator. They contain no personal data. */
export function toCostOptionsView(table: PublishedCostTable): CostOptionsView {
  return {
    country: table.country,
    currency: table.currency,
    version: table.version,
    effectiveFrom: table.effectiveFrom.toISOString(),
    cityTiers: table.cityTiers.map(({ key, label }) => ({ key, label })),
    categories: table.categories.map(({ key, label }) => ({ key, label })),
    questions: table.questions.map((question) => ({
      key: question.key,
      label: question.label,
      category: question.category,
      options: question.options.map((option) => ({ key: option.key, label: option.label, amountsMinor: { ...option.amountsMinor } })),
    })),
  };
}

/** COST-02: the authoritative calculation, always from stored rates. */
export const calculateCostDefinition = {
  name: "cost.calculate",
  access: { kind: "public" },
  input: calculateCostSchema,
  rateLimit: { limit: 60, windowMs: MINUTE_MS },
  handler: async (input, ctx) => {
    const table = await findActiveTable(input.country, ctx.deps.clock);
    if (!table) throw new AppError("NOT_FOUND", "Cost rates aren't available yet.");
    const result = calculateCost(table, { cityTier: input.cityTier, selections: input.selections });
    if (!result.ok) {
      throw new AppError(
        "VALIDATION_FAILED",
        "Some answers aren't valid for this calculator.",
        result.problems.map((problem) => ({ field: problem.field, code: "invalid_option", message: problem.message })),
      );
    }
    return {
      version: table.version,
      effectiveFrom: table.effectiveFrom.toISOString(),
      currency: result.currency,
      totalMinor: result.totalMinor,
      categories: result.categories,
    };
  },
} satisfies GuardDefinition<typeof calculateCostSchema, CostResultView>;
