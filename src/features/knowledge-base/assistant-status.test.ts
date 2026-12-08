import { describe, expect, it } from "vitest";

import { assistantStatus } from "./assistant-status";

// 2026-11-30 21:00 UTC is already 1 Dec in Pakistan (UTC+5).
const now = new Date("2026-11-30T21:00:00Z");

describe("assistant status (QA #33)", () => {
  it("gives each reason, using the Pakistan date for the review date", () => {
    expect(assistantStatus({ useInAssistant: true, reviewDate: "2026-12-01" }, now)).toBe("used");
    expect(assistantStatus({ useInAssistant: true, reviewDate: "2026-11-30" }, now)).toBe("review_passed");
    expect(assistantStatus({ useInAssistant: false, reviewDate: "2027-01-01" }, now)).toBe("not_ticked");
    expect(assistantStatus({ useInAssistant: true, reviewDate: null }, now)).toBe("no_review_date");
    expect(assistantStatus(null, now)).toBeNull();
  });
});
