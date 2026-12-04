import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime } from "./format-date";

describe("formatDate", () => {
  it("writes calendar dates as '1 Feb 2027' without shifting the day", () => {
    expect(formatDate("2027-02-01")).toBe("1 Feb 2027");
    expect(formatDate("2026-09-30")).toBe("30 Sep 2026");
  });

  it("shows instants in Pakistan time", () => {
    // 20:00 UTC on 31 Jan is 01:00 on 1 Feb in Pakistan (UTC+5).
    expect(formatDate("2027-01-31T20:00:00.000Z")).toBe("1 Feb 2027");
    expect(formatDate(new Date("2027-01-31T20:00:00.000Z"))).toBe("1 Feb 2027");
    expect(formatDateTime("2027-01-31T20:00:00.000Z")).toBe("1 Feb 2027, 01:00");
  });

  it("keeps a calendar date without a time, and never throws on empty or odd input", () => {
    expect(formatDateTime("2027-02-01")).toBe("1 Feb 2027");
    expect(formatDate(null)).toBe("");
    expect(formatDate("")).toBe("");
    expect(formatDate("not a date")).toBe("not a date");
  });
});
