/**
 * The UK calculator's questions (SRD 4.7, COST-01; decision 2026-11-21).
 * This holds structure only, never amounts: those are entered by a Super Admin.
 * [TBC] Option names beyond the SRD's examples are for Haider to confirm.
 */
export const UK_COST_STRUCTURE = {
  country: "GB",
  currency: "GBP",
  cityTiers: [
    { key: "city_centre", label: "City centre" },
    { key: "suburbs", label: "Suburbs" },
  ],
  categories: [
    { key: "housing", label: "Housing" },
    { key: "food", label: "Food" },
    { key: "transport_daily", label: "Transport and daily life" },
    { key: "clothing_personal", label: "Clothing and personal" },
  ],
  questions: [
    {
      key: "accommodation",
      label: "Accommodation",
      category: "housing",
      options: [
        { key: "own_apartment", label: "Own apartment" },
        { key: "shared_house", label: "Shared house" },
        { key: "university_halls", label: "University halls" },
      ],
    },
    {
      key: "groceries",
      label: "Groceries",
      category: "food",
      options: [
        { key: "budget", label: "Budget" },
        { key: "standard", label: "Standard" },
        { key: "premium", label: "Premium" },
      ],
    },
    {
      key: "eating_out",
      label: "Eating out",
      category: "food",
      options: [
        { key: "rarely", label: "Rarely" },
        { key: "sometimes", label: "Sometimes" },
        { key: "often", label: "Often" },
      ],
    },
    {
      key: "commute",
      label: "Commute",
      category: "transport_daily",
      options: [
        { key: "walk_cycle", label: "Walk or cycle" },
        { key: "bus", label: "Bus" },
        { key: "train_tube", label: "Train or Tube" },
      ],
    },
    {
      key: "mobile_plan",
      label: "Mobile plan",
      category: "transport_daily",
      options: [
        { key: "basic", label: "Basic" },
        { key: "standard", label: "Standard" },
        { key: "unlimited", label: "Unlimited" },
      ],
    },
    {
      key: "entertainment",
      label: "Entertainment",
      category: "transport_daily",
      options: [
        { key: "low", label: "Low" },
        { key: "medium", label: "Medium" },
        { key: "high", label: "High" },
      ],
    },
    {
      key: "gym",
      label: "Gym",
      category: "transport_daily",
      options: [
        { key: "none", label: "No gym" },
        { key: "budget", label: "Budget gym" },
        { key: "premium", label: "Premium gym" },
      ],
    },
    {
      key: "shopping",
      label: "Clothing and shopping",
      category: "clothing_personal",
      options: [
        { key: "minimal", label: "Minimal" },
        { key: "moderate", label: "Moderate" },
        { key: "frequent", label: "Frequent" },
      ],
    },
  ],
} as const;

/** Largest amount a single option may have: £999,999.99 in pence. */
export const MAX_AMOUNT_MINOR = 99_999_999;
