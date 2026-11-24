import { describe, expect, it } from "vitest";

import { suggestionsFor } from "./careers";
import { answerProblems, bankProblems, RIASEC, type RiasecType, scoreRiasec, STARTER_BANK } from "./riasec";

/** Every item answered with the value for its type. */
const profile = (values: Partial<Record<RiasecType, number>>, fallback = 3) => Object.fromEntries(STARTER_BANK.items.map((item) => [item.id, values[item.type] ?? fallback]));

describe("PSY-01 RIASEC scoring", () => {
  it("the starter bank has 42 items, 7 per type, unique ids", () => {
    expect(STARTER_BANK.items).toHaveLength(42);
    for (const type of RIASEC) expect(STARTER_BANK.items.filter((item) => item.type === type)).toHaveLength(7);
    expect(bankProblems(STARTER_BANK)).toEqual([]);
  });

  it("validation profiles give the expected top-3 codes", () => {
    expect(scoreRiasec(STARTER_BANK, profile({ I: 5, A: 4, S: 4, R: 1, E: 2, C: 2 })).code).toBe("IAS");
    expect(scoreRiasec(STARTER_BANK, profile({ E: 5, C: 4, S: 3, R: 1, I: 1, A: 2 })).code).toBe("ECS");
    expect(scoreRiasec(STARTER_BANK, profile({ R: 5, I: 4, C: 3, A: 1, S: 1, E: 2 })).code).toBe("RIC");
  });

  it("ties keep the fixed R-I-A-S-E-C order, so all-equal answers give RIA", () => {
    expect(scoreRiasec(STARTER_BANK, profile({}, 3)).code).toBe("RIA");
    expect(scoreRiasec(STARTER_BANK, profile({ S: 5, C: 5, A: 5 }, 1)).code).toBe("ASC");
  });

  it("percent runs 0–100 across each type's range", () => {
    const result = scoreRiasec(STARTER_BANK, profile({ R: 5, I: 1 }));
    expect(result.percent.R).toBe(100);
    expect(result.percent.I).toBe(0);
    expect(result.percent.A).toBe(50);
    expect(result.scores.R).toBe(35);
  });

  it("rejects missing, off-scale and unknown answers", () => {
    const answers = profile({});
    delete answers.q01;
    expect(answerProblems(STARTER_BANK, answers)).toEqual(["q01: missing"]);
    expect(answerProblems(STARTER_BANK, { ...profile({}), q02: 6 })).toEqual(["q02: not on the 1–5 scale"]);
    expect(answerProblems(STARTER_BANK, { ...profile({}), q99: 3 })).toEqual(["q99: not in this test"]);
    expect(() => scoreRiasec(STARTER_BANK, { ...profile({}), q03: 2.5 })).toThrow();
  });

  it("PSY-02: suggestions follow the code's order without repeats", () => {
    const { careers, subjects } = suggestionsFor("IAS");
    expect(careers[0]).toBe("Data scientist");
    expect(new Set(careers).size).toBe(careers.length);
    expect(subjects.slice(0, 3)).toEqual(["computer-science", "science", "medicine"]);
  });
});
