export type CostKeyLabel = { key: string; label: string };
export type CostOption = CostKeyLabel & { amountsMinor: Record<string, number> };
export type CostQuestion = CostKeyLabel & { category: string; options: CostOption[] };

export type RateTableForCalculation = {
  currency: string;
  cityTiers: CostKeyLabel[];
  categories: CostKeyLabel[];
  questions: CostQuestion[];
};

/** The public rate table sent to the calculator. */
export type CostOptionsView = RateTableForCalculation & {
  country: string;
  version: number;
  effectiveFrom: string;
};

export type CostResultView = {
  version: number;
  effectiveFrom: string;
  currency: string;
  /** Monthly total in pence. Tuition is not included. */
  totalMinor: number;
  categories: { key: string; label: string; subtotalMinor: number }[];
};
