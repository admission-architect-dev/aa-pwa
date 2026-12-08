import { describe, expect, it } from "vitest";

import { NO_GRADE_REASON } from "../matching";
import { EXPLANATION_SYSTEM_PROMPT, explanationPayload, type SearchResult } from "./universities";

const result = (extra: Partial<SearchResult>): SearchResult =>
  ({
    courseId: "c1",
    universityName: "University of Leeds",
    courseName: "MSc Computer Science",
    country: "GB",
    tuition: { amountMinor: 30_000_00, currency: "GBP" },
    checkCurrentFee: false,
    englishIelts: 6.5,
    intakes: [9],
    fit: "target",
    reasons: ["Your grades meet the stated requirement."],
    score: 0.5,
    ...extra,
  }) as SearchResult;

describe("UNI-05 AI results explanation (QA #39)", () => {
  it("sends 'Fit unknown', never 'Target', for a course whose grades couldn't be compared", () => {
    const [record] = JSON.parse(explanationPayload([result({ fit: "unknown", reasons: [NO_GRADE_REASON] })])) as Array<{ fit: string }>;
    expect(record?.fit).toBe("Fit unknown");
  });

  it("still sends Reach / Target / Safe when grades were compared", () => {
    const records = JSON.parse(explanationPayload([result({ fit: "reach" }), result({ fit: "target" }), result({ fit: "safe" })])) as Array<{ fit: string }>;
    expect(records.map((record) => record.fit)).toEqual(["Reach", "Target", "Safe"]);
  });

  it("tells the AI not to label unknown-fit courses and to suggest adding grades", () => {
    expect(EXPLANATION_SYSTEM_PROMPT).toContain('"Fit unknown"');
    expect(EXPLANATION_SYSTEM_PROMPT).toMatch(/never call it Reach, Target or Safe/);
    expect(EXPLANATION_SYSTEM_PROMPT).toMatch(/adding grades to the profile/);
  });
});
