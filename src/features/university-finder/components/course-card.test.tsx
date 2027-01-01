import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { StudentCourse } from "../server/universities";
import { CourseCard } from "./course-card";

const course = {
  courseId: "c1",
  courseName: "MSc Data Science",
  universityName: "Test University",
  city: "London",
  country: "GB",
  level: "masters",
  durationMonths: 12,
  intakes: [9, 1],
  tuition: { amountMinor: 2500000, currency: "GBP", academicYear: "2027/28", sourceUrl: "https://www.test-university.ac.uk/fees/msc-data", verifiedOn: "2026-11-28" },
  checkCurrentFee: false,
  deadlinePassed: false,
  englishIelts: 6.5,
  academicNote: null,
  ranking: null,
  deadline: null,
  courseUrl: "https://www.test-university.ac.uk/msc-data",
  entryRoute: null,
  qualificationType: null,
  campus: "",
  features: [],
} as unknown as StudentCourse;

describe("CourseCard", () => {
  it("lists start dates when known and leaves the line out when there are none (QA, 17 Dec)", () => {
    expect(renderToStaticMarkup(<CourseCard course={course} />)).toContain("Sep, Jan");
    const html = renderToStaticMarkup(<CourseCard course={{ ...course, intakes: [] }} />);
    expect(html).not.toMatch(/start dates/i);
    expect(html).not.toMatch(/·\s*<\/p>/);
  });

  it("never shows students the fee source or the date it was checked (QA #13)", () => {
    const html = renderToStaticMarkup(<CourseCard course={course} fit="target" />);
    expect(html).not.toContain("/fees/msc-data");
    expect(html).not.toContain("2026-11-28");
    expect(html).not.toContain("28 Nov 2026");
    expect(html).not.toMatch(/fee checked/i);
  });

  it("still shows the fee source to staff views that ask for it", () => {
    const html = renderToStaticMarkup(<CourseCard course={course} showFeeSource />);
    expect(html).toContain('href="https://www.test-university.ac.uk/fees/msc-data"');
    expect(html).toContain(">28 Nov 2026</a>");
  });

  it("writes the fit as a word and shows the yearly fee", () => {
    const html = renderToStaticMarkup(<CourseCard course={course} fit="reach" />);
    expect(html).toContain(">Reach</span>");
    expect(html).toContain("/ year");
    expect(html).toContain("1 year");
  });

  it("shows New Zealand, Malaysian and Turkish fees with their currency", () => {
    const shown = (currency: string, amountMinor: number) => renderToStaticMarkup(<CourseCard course={{ ...course, tuition: { ...course.tuition, currency, amountMinor } } as StudentCourse} />).replace(/\u00a0/g, " ");
    expect(shown("NZD", 40_000_00)).toContain(">NZ$40,000</span>");
    expect(shown("MYR", 60_000_00)).toContain(">MYR 60,000</span>");
    expect(shown("TRY", 1_250_000_00)).toContain(">TRY 1,250,000</span>");
  });

  it("flags a fee to re-check in words", () => {
    expect(renderToStaticMarkup(<CourseCard course={{ ...course, checkCurrentFee: true } as StudentCourse} />)).toContain("Check current fee");
  });

  it("shows a neutral 'Fit unknown' pill instead of guessing a fit, and dates as '1 Feb 2027'", () => {
    const html = renderToStaticMarkup(<CourseCard course={{ ...course, deadline: "2027-02-01" } as StudentCourse} fit="unknown" />);
    expect(html).toContain("Fit unknown");
    expect(html).not.toMatch(/>(Target|Reach|Safe)</);
    expect(html).toContain("1 Feb 2027");
  });

  it("shows a deadline that is still ahead as 'Apply by'", () => {
    const html = renderToStaticMarkup(<CourseCard course={{ ...course, deadline: "2027-01-13" } as StudentCourse} />);
    expect(html).toContain("Apply by: </dt>");
    expect(html).not.toContain("Deadline was");
    expect(html).not.toContain("Ask us");
  });

  it("says when a deadline has passed and links students to the contact form, never 'Apply by' an old date", () => {
    const html = renderToStaticMarkup(<CourseCard course={{ ...course, deadline: "2027-01-13", deadlinePassed: true } as StudentCourse} />);
    expect(html).toContain("Deadline was ");
    expect(html).toContain("13 Jan 2027");
    expect(html).toMatch(/<a [^>]*href="\/contact\?utm_source=university-finder"[^>]*>Ask us if you can still apply<\/a>/);
    expect(html).not.toContain("Apply by");
  });

  it("tells staff a deadline has passed without asking them to contact us", () => {
    const html = renderToStaticMarkup(<CourseCard course={{ ...course, deadline: "2027-01-13", deadlinePassed: true } as StudentCourse} showFeeSource />);
    expect(html).toContain("Deadline was ");
    expect(html).not.toContain("Ask us");
  });

  it("a course without a confirmed fee says so and links to the university's course page; no source notes on the card", () => {
    const html = renderToStaticMarkup(<CourseCard course={{ ...course, tuition: null, checkCurrentFee: false } as StudentCourse} fit="target" />);
    expect(html).toContain("Fee not listed yet: check current fee");
    expect(html).toMatch(/<a href="https:\/\/www\.test-university\.ac\.uk\/msc-data"[^>]*>on the university&#x27;s course page<\/a>/);
    expect(html).not.toContain("/ year");
    expect(html).not.toMatch(/HESA|Discover Uni|CRICOS|CC BY/);
  });

  it("a course with a fee never carries the HESA credit either (it belongs under the results)", () => {
    expect(renderToStaticMarkup(<CourseCard course={course} fit="target" />)).not.toMatch(/HESA|Discover Uni|CRICOS|CC BY/);
  });

  describe("no tuition fee, missing fee and a normal fee", () => {
    const text = (extra: Record<string, unknown>, staff = false) =>
      renderToStaticMarkup(<CourseCard course={{ ...course, ...extra } as StudentCourse} showFeeSource={staff} />).replace(/<[^>]+>/g, "").replace(/\u00a0/g, " ");
    const fee = (amountMinor: number) => ({ amountMinor, currency: "EUR", academicYear: "2026/27" });

    it("says 'No tuition fee' with the year for a fee of 0, never €0", () => {
      for (const staff of [false, true]) {
        const shown = text({ country: "FR", tuition: fee(0) }, staff);
        expect(shown).toContain("No tuition fee (2026/27)");
        expect(shown).not.toMatch(/€|\/ year|Fee not listed|semester contribution/);
      }
    });

    it("adds the semester contribution in Germany, only when the fee is 0", () => {
      expect(text({ country: "DE", tuition: fee(0) })).toContain("You still pay a semester contribution to the university.");
      expect(text({ country: "DE", tuition: fee(3_000_00) })).not.toContain("semester contribution");
      expect(text({ country: "DE", tuition: null })).not.toContain("semester contribution");
    });

    it("keeps a missing fee and a normal fee as they were", () => {
      const missing = text({ country: "DE", tuition: null });
      expect(missing).toContain("Fee not listed yet: check current fee");
      expect(missing).not.toContain("No tuition fee");
      const normal = text({ country: "DE", tuition: fee(3_000_00) });
      expect(normal).toContain("€3,000 / year (2026/27)");
      expect(normal).not.toContain("No tuition fee");
    });
  });
});
