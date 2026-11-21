import { describe, expect, it } from "vitest";

import { FAKE_TABLE, firstOptions } from "../../../../tests/fixtures/cost-rate-table.fixture";
import { UK_COST_STRUCTURE } from "../constants/cost.constants";
import { calculateCost } from "./calculate-cost";

describe("COST-02 calculation (fake test rates)", () => {
  it("returns the monthly total and the four category subtotals", () => {
    const result = calculateCost(FAKE_TABLE, { cityTier: "suburbs", selections: firstOptions() });
    expect(result).toEqual({
      ok: true,
      currency: "GBP",
      totalMinor: 36_000,
      categories: [
        { key: "housing", label: "Housing", subtotalMinor: 1_000 },
        { key: "food", label: "Food", subtotalMinor: 5_000 },
        { key: "transport_daily", label: "Transport and daily life", subtotalMinor: 22_000 },
        { key: "clothing_personal", label: "Clothing and personal", subtotalMinor: 8_000 },
      ],
    });
  });

  it("uses the chosen city tier and option", () => {
    const selections = { ...firstOptions(), accommodation: UK_COST_STRUCTURE.questions[0]?.options[2]?.key ?? "" };
    const result = calculateCost(FAKE_TABLE, { cityTier: "city_centre", selections });
    expect(result.ok && result.categories[0]?.subtotalMinor).toBe(6_000);
  });

  it("is deterministic and whole pence", () => {
    const input = { cityTier: "city_centre", selections: firstOptions() };
    const first = calculateCost(FAKE_TABLE, input);
    expect(calculateCost(FAKE_TABLE, input)).toEqual(first);
    expect(first.ok && Number.isInteger(first.totalMinor)).toBe(true);
  });

  it.each([
    ["an unknown tier", { cityTier: "moon", selections: firstOptions() }, "cityTier"],
    ["an inherited tier name", { cityTier: "constructor", selections: firstOptions() }, "cityTier"],
    ["a missing answer", { cityTier: "suburbs", selections: { accommodation: "shared_house" } }, "selections.groceries"],
    ["an unknown option", { cityTier: "suburbs", selections: { ...firstOptions(), gym: "yacht" } }, "selections.gym"],
    ["an unknown question", { cityTier: "suburbs", selections: { ...firstOptions(), tuition: "high" } }, "selections.tuition"],
  ])("reports %s", (_name, input, field) => {
    const result = calculateCost(FAKE_TABLE, input);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems.map((problem) => problem.field)).toContain(field);
  });
});
