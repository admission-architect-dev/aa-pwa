import { UK_COST_STRUCTURE } from "@/features/cost/constants/cost.constants";
import type { CostQuestion, RateTableForCalculation } from "@/features/cost/types/cost.types";

/**
 * TEST FIXTURE ONLY. These amounts are made up to exercise the calculator.
 * They are not real UK living costs and must never be loaded into a real database.
 * Each option costs (question index + 1) × (option index + 1) × £10, doubled in the city centre.
 */
export function fakeQuestions(): CostQuestion[] {
  return UK_COST_STRUCTURE.questions.map((question, questionIndex) => ({
    ...question,
    options: question.options.map((option, optionIndex) => {
      const suburbs = (questionIndex + 1) * (optionIndex + 1) * 1000;
      return { ...option, amountsMinor: { city_centre: suburbs * 2, suburbs } };
    }),
  }));
}

export const FAKE_TABLE: RateTableForCalculation = {
  currency: UK_COST_STRUCTURE.currency,
  cityTiers: [...UK_COST_STRUCTURE.cityTiers],
  categories: [...UK_COST_STRUCTURE.categories],
  questions: fakeQuestions(),
};

/** The first option of every question. */
export function firstOptions(): Record<string, string> {
  return Object.fromEntries(UK_COST_STRUCTURE.questions.map((question) => [question.key, question.options[0]?.key ?? ""]));
}
