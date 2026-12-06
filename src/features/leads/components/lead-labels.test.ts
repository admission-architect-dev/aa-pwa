import { describe, expect, it } from "vitest";

import { LEAD_SOURCES } from "../constants/lead.constants";
import { LEAD_SOURCE_LABELS, leadSourceLabel } from "./lead-labels";

describe("lead source labels (QA #32)", () => {
  it("has words for every source, never the raw code", () => {
    for (const source of LEAD_SOURCES) expect(LEAD_SOURCE_LABELS[source]).not.toContain("_");
    expect(leadSourceLabel("ielts_sample")).toBe("IELTS sample");
    expect(leadSourceLabel("enquiry")).toBe("Enquiry");
  });
});
