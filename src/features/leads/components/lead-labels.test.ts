import { describe, expect, it } from "vitest";

import { LEAD_SOURCES } from "../constants/lead.constants";
import { LEAD_SOURCE_LABELS, leadLevelLabel, leadSourceLabel } from "./lead-labels";

describe("lead source labels (QA #32)", () => {
  it("has words for every source, never the raw code", () => {
    for (const source of LEAD_SOURCES) expect(LEAD_SOURCE_LABELS[source]).not.toContain("_");
    expect(leadSourceLabel("ielts_sample")).toBe("IELTS sample");
    expect(leadSourceLabel("enquiry")).toBe("Enquiry");
  });
});

describe("lead levels", () => {
  it("use the app's usual wording", () => {
    expect(leadLevelLabel("Masters")).toBe("Master's");
    expect(leadLevelLabel("Bachelors")).toBe("Bachelor's");
    expect(leadLevelLabel("PhD")).toBe("PhD");
    expect(leadLevelLabel(null)).toBeNull();
  });
});
