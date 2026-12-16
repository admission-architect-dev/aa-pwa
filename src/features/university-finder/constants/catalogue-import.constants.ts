/**
 * Catalogue import (Admin → Universities → Import catalogue): the workbook's sheets and
 * columns. Headers match case-insensitively; any other column starting with "x_" is ignored.
 * `aliases` lets dataset exports that prefix optional columns with "x_" (the UK Discover Uni
 * base file) fill the real field instead of being ignored.
 */
export type ImportColumn = { header: string; required: boolean; aliases?: readonly string[] };

export const UNIVERSITIES_SHEET = "Universities";
export const COURSES_SHEET = "Courses";

export const UNIVERSITY_COLUMNS = [
  { header: "University name", required: true },
  { header: "Country", required: true },
  { header: "City", required: true },
  { header: "Website", required: true },
  { header: "Ranking source", required: true },
  { header: "Ranking year", required: true },
  { header: "Rank", required: true },
  { header: "Internal notes", required: true },
  { header: "Pathway provider", required: true },
  { header: "Commission %", required: true },
  { header: "Partner", required: true },
  { header: "Active", required: true },
] as const satisfies readonly ImportColumn[];

export const COURSE_COLUMNS = [
  { header: "University name", required: true },
  { header: "Country", required: true },
  { header: "Course name", required: true },
  { header: "Level", required: true },
  { header: "Subject", required: true },
  { header: "Duration (months)", required: true },
  { header: "Intakes (months, e.g. 9)", required: true, aliases: ["Intakes"] },
  { header: "Tuition per year (international)", required: true },
  { header: "Currency", required: true },
  { header: "Academic year", required: true },
  { header: "Fee source URL", required: true },
  { header: "Fee checked on", required: true },
  { header: "IELTS overall", required: true },
  { header: "English note", required: true },
  { header: "Min percent (Pakistan)", required: true },
  { header: "Academic entry note", required: true },
  { header: "Deadline", required: true },
  { header: "Course URL", required: true },
  { header: "Internal notes", required: true },
  { header: "Active", required: true },
  { header: "Entry route", required: false, aliases: ["x_entry_route"] },
  { header: "Qualification type", required: false, aliases: ["x_qualification_type"] },
  { header: "Campus", required: false, aliases: ["x_campus"] },
  { header: "Course features", required: false, aliases: ["x_course_features"] },
  { header: "x_UKPRN", required: false },
  { header: "x_course_id", required: false },
  { header: "x_ucas_code", required: false },
] as const satisfies readonly ImportColumn[];

/**
 * Working columns from the fee collector (catalogue-collector). Not part of the template; read only
 * to decide whether a row's fee may reach students: `x_status` is "ok" or "needs review: …" (e.g.
 * "fee for an earlier year", "fee year not stated"), `x_fee_verified` is "yes" only for a checked
 * fee for the current year.
 */
export const COLLECTOR_COLUMNS = [
  { header: "x_status", required: false },
  { header: "x_fee_verified", required: false },
] as const satisfies readonly ImportColumn[];

/** The collector's list of rows a person should look at; a row listed here never gets a student-facing fee. */
export const NEEDS_REVIEW_SHEET = "NeedsReview";
export const NEEDS_REVIEW_COLUMNS = [
  { header: "University name", required: true },
  { header: "Course name", required: true },
  { header: "Course URL", required: false },
  { header: "Issue", required: true },
  { header: "x_course_id", required: false },
] as const satisfies readonly ImportColumn[];

export type UniversityHeader = (typeof UNIVERSITY_COLUMNS)[number]["header"];
export type CourseHeader = (typeof COURSE_COLUMNS)[number]["header"];

/** One example row per sheet for the template (a made-up university). */
export const UNIVERSITY_EXAMPLE: Record<UniversityHeader, string | number | boolean | null> = {
  "University name": "Example University",
  Country: "GB",
  City: "Leeds",
  Website: "https://www.example.ac.uk",
  "Ranking source": "QS",
  "Ranking year": 2026,
  Rank: 250,
  "Internal notes": "Staff only, never shown to students",
  "Pathway provider": null,
  "Commission %": 12,
  Partner: false,
  Active: true,
};

export const COURSE_EXAMPLE: Record<CourseHeader, string | number | boolean | null> = {
  "University name": "Example University",
  Country: "GB",
  "Course name": "BSc Computer Science with Foundation Year",
  Level: "bachelors",
  Subject: "computer-science",
  "Duration (months)": 48,
  "Intakes (months, e.g. 9)": "9, 1",
  "Tuition per year (international)": 18500,
  Currency: "GBP",
  "Academic year": "2026/27",
  "Fee source URL": "https://www.example.ac.uk/fees",
  "Fee checked on": "2026-11-01",
  "IELTS overall": 6,
  "English note": "No band below 5.5",
  "Min percent (Pakistan)": 60,
  "Academic entry note": "FSc / A levels; foundation year for lower grades",
  Deadline: "2027-06-30",
  "Course URL": "https://www.example.ac.uk/courses/computer-science-foundation",
  "Internal notes": null,
  Active: false,
  "Entry route": "Includes foundation year",
  "Qualification type": "BSc",
  Campus: "City Campus",
  "Course features": "placement year option; year abroad option",
  x_UKPRN: "10000000",
  x_course_id: "EX-CS-FY",
  x_ucas_code: "G401",
};

/** Upload cap: the 27,030-course UK file is about 3.6 MB; 50,000+ courses fit comfortably. */
export const MAX_IMPORT_BYTES = 30 * 1024 * 1024;
/**
 * R140: Vercel refuses request bodies over about 4.5 MB, so the browser sends the file in
 * parts of at most 3 MB (decimal), reassembled and checked on the server.
 */
export const IMPORT_PART_BYTES = 3_000_000;
export const MAX_IMPORT_UNIVERSITIES = 10_000;
export const MAX_IMPORT_COURSES = 100_000;
