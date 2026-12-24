import { describe, expect, it } from "vitest";

import { consultationHref } from "@/features/content/constants/services";

import { enquiryKindOf, LEAD_SOURCES } from "../constants/lead.constants";
import { LEAD_SOURCE_LABELS, leadLevelLabel, leadSourceLabel } from "./lead-labels";

describe("lead source labels (QA #32)", () => {
  it("has words for every source, never the raw code", () => {
    for (const source of LEAD_SOURCES) expect(LEAD_SOURCE_LABELS[source]).not.toContain("_");
    expect(leadSourceLabel("ielts_sample")).toBe("IELTS sample");
    expect(leadSourceLabel("enquiry")).toBe("Enquiry");
  });
});

describe("what an enquiry is about", () => {
  it("follows the source the internship pages put on their contact links", () => {
    const sourceOf = (href: string) => ({ source: new URL(href, "https://example.com").searchParams.get("utm_source") });
    expect(enquiryKindOf(sourceOf(consultationHref("virtual-internships")))).toBe("internship");
    expect(enquiryKindOf(sourceOf(consultationHref("services")))).toBe("study_abroad");
    expect(enquiryKindOf(null)).toBe("study_abroad");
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
