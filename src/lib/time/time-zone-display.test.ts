import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { formatPakistanTime, formatPakistanTime12 } from "./format-date";

/**
 * QA #11: dates and times shown to people are in Pakistan time (or a zone the person
 * chose), never the server's clock, which is UTC on Vercel. Every Intl.DateTimeFormat
 * and toLocale*String call must name a time zone on the same line.
 */
const FORMATTER = /new Intl\.DateTimeFormat\(|\.toLocale(Date|Time)?String\(/;
const NOT_A_DATE = /maximumFractionDigits|minimumFractionDigits/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("QA #11: shown times name a time zone", () => {
  it("has no date or time formatter without a timeZone", () => {
    const offenders: string[] = [];
    for (const path of sourceFiles("src")) {
      const lines = readFileSync(path, "utf8").split("\n");
      lines.forEach((line, index) => {
        // Options may continue on the next lines (e.g. src/lib/time/zoned.ts).
        const call = lines.slice(index, index + 4).join(" ");
        if (FORMATTER.test(line) && !call.includes("timeZone") && !NOT_A_DATE.test(call)) offenders.push(`${path.replace(/\\/g, "/")}:${index + 1}: ${line.trim()}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("writes reset times in Pakistan time", () => {
    // UTC midnight is 05:00 in Pakistan (no daylight saving).
    expect(formatPakistanTime(new Date("2026-12-08T00:00:00Z"))).toBe("05:00 Pakistan time");
    expect(formatPakistanTime12(new Date("2026-12-08T00:00:00Z"))).toBe("5:00 am Pakistan time");
    expect(formatPakistanTime12(new Date("2026-12-08T07:05:00Z"))).toBe("12:05 pm Pakistan time");
    expect(formatPakistanTime12(new Date("2026-12-08T19:30:00Z"))).toBe("12:30 am Pakistan time");
  });
});
