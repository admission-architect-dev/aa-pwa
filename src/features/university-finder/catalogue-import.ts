import { z } from "zod";

import type { CellValue, SheetRow, Workbook } from "@/lib/files/xlsx";

import {
  COLLECTOR_COLUMNS,
  COURSE_COLUMNS,
  COURSES_SHEET,
  NEEDS_REVIEW_COLUMNS,
  NEEDS_REVIEW_SHEET,
  type CourseHeader,
  type ImportColumn,
  MAX_IMPORT_COURSES,
  MAX_IMPORT_UNIVERSITIES,
  UNIVERSITIES_SHEET,
  UNIVERSITY_COLUMNS,
  type UniversityHeader,
} from "./constants/catalogue-import.constants";
import { COUNTRY_NAMES, ENTRY_ROUTE_LABELS, ENTRY_ROUTES, type EntryRoute, FEE_CURRENCIES, type FeeCurrency, isIntegratedMasters, LEVEL_LABELS, LEVELS, type Level, MONTHS } from "./constants/university.constants";
import { SUBJECT_KEYS, SUBJECTS, type SubjectKey } from "./matching";
import { academicYear, httpsUrl, ielts, isoDate, isUniversitySource, MAX_TUITION_MINOR, siteHost, webUrl } from "./schemas/catalogue.schema";

/**
 * Catalogue import, the pure part: workbook rows → Zod-validated rows → a plan of
 * new / updated / unchanged / error per row, compared with what's in the database.
 * No database access here, so every rule is unit tested; the server module loads the
 * existing records, stores the plan and applies it in chunks.
 */

export type ImportSheet = typeof UNIVERSITIES_SHEET | typeof COURSES_SHEET | typeof NEEDS_REVIEW_SHEET | "File";
export type ImportIssue = { sheet: ImportSheet; row: number | null; label: string; column: string | null; message: string };

// ─── Cell coercion ─────────────────────────────────────────────────────────

const cell = z.union([z.string(), z.number(), z.boolean(), z.null()]);

function asText(value: CellValue | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  return String(value).trim();
}

/** "18,500", "£18 500.50" → 18500.5; text that isn't a number stays text so the schema rejects it. */
function asNumber(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value;
  const text = String(value).trim();
  if (text === "") return null;
  const cleaned = text.replace(/[,\s£$€]/g, "").replace(/%$/, "");
  const number = Number(cleaned);
  return cleaned !== "" && Number.isFinite(number) ? number : text;
}

/** TRUE/FALSE, yes/no, 1/0; blank stays undefined so a required column can say so. */
function asBoolean(value: unknown): unknown {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1 ? true : value === 0 ? false : value;
  const text = asText(value as CellValue).toLowerCase();
  if (text === "") return undefined;
  if (["true", "yes", "y", "1"].includes(text)) return true;
  if (["false", "no", "n", "0"].includes(text)) return false;
  return text;
}

const EXCEL_EPOCH_SERIAL = 25_569; // 1970-01-01

/** Excel date serials, 2026-12-31 (with or without time) and 31/12/2026 → "2026-12-31". */
export function asIsoDate(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    if (value < 1 || value > 2_958_465) return String(value);
    return new Date(Math.round((value - EXCEL_EPOCH_SERIAL) * 86_400_000)).toISOString().slice(0, 10);
  }
  const text = asText(value as CellValue);
  if (text === "") return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  const parts = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3], dmy[2], dmy[1]] : null;
  if (!parts) return text;
  return `${parts[0]}-${String(parts[1]).padStart(2, "0")}-${String(parts[2]).padStart(2, "0")}`;
}

function realDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const optionalText = (max: number) =>
  cell
    .optional()
    .transform((value) => asText(value ?? null))
    .pipe(z.string().max(max, `Keep it under ${max} characters`));
const requiredText = (min: number, max: number) =>
  cell
    .optional()
    .transform((value) => asText(value ?? null))
    .pipe(z.string().min(1, "Required").min(min, `At least ${min} characters`).max(max, `Keep it under ${max} characters`));
const nullableText = (max: number) => optionalText(max).transform((value) => value || null);
const optionalNumber = (build: (number: z.ZodNumber) => z.ZodNumber) => z.preprocess(asNumber, build(z.number({ message: "Enter a number" })).nullable());
const requiredBoolean = z.preprocess(asBoolean, z.boolean({ message: "Enter TRUE or FALSE" }));
const optionalBoolean = z.preprocess((value) => asBoolean(value) ?? false, z.boolean({ message: "Enter TRUE or FALSE" }));
const optionalDate = z.preprocess(asIsoDate, isoDate.refine(realDate, "That date doesn't exist").nullable());
const optionalUrl = (schema: z.ZodType<string>) => z.preprocess((value) => asText(value as CellValue) || null, schema.nullable());

const COUNTRY_BY_NAME = new Map(Object.entries(COUNTRY_NAMES).map(([code, name]) => [name.toLowerCase(), code]));
COUNTRY_BY_NAME.set("uk", "GB");
COUNTRY_BY_NAME.set("usa", "US");
COUNTRY_BY_NAME.set("uae", "AE");

const country = z.preprocess(
  (value) => {
    const text = asText(value as CellValue);
    return COUNTRY_BY_NAME.get(text.toLowerCase()) ?? text.toUpperCase();
  },
  z
    .string()
    .min(1, "Required")
    .refine((code) => code in COUNTRY_NAMES, "Unknown country: use a two-letter code such as GB, ES, HU or AE"),
);

function lookup<T extends string>(labels: Record<T, readonly string[]>): (value: unknown) => unknown {
  const map = new Map<string, T>();
  for (const [key, names] of Object.entries(labels) as [T, readonly string[]][]) for (const name of [key, ...names]) map.set(name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), key);
  return (value) => {
    const text = asText(value as CellValue);
    if (text === "") return null;
    return map.get(text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()) ?? text;
  };
}

const LEVEL_NAMES: Record<Level, readonly string[]> = {
  foundation: [LEVEL_LABELS.foundation, "International foundation year", "Foundation", "IFY", "Pre-degree", "Pathway"],
  diploma: [LEVEL_LABELS.diploma, "HND", "Foundation degree", "Higher National Diploma", "Diploma"],
  bachelors: [LEVEL_LABELS.bachelors, "Bachelor", "Bachelors", "Undergraduate", "Degree"],
  integrated_masters: [LEVEL_LABELS.integrated_masters, "Integrated Masters", "Integrated Master", "Undergraduate Masters"],
  masters: [LEVEL_LABELS.masters, "Master", "Masters", "Postgraduate"],
  phd: [LEVEL_LABELS.phd, "Doctorate", "Doctoral"],
};
const ROUTE_NAMES: Record<EntryRoute, readonly string[]> = {
  direct: [ENTRY_ROUTE_LABELS.direct, "Direct"],
  includes_foundation: [ENTRY_ROUTE_LABELS.includes_foundation, "With foundation year", "Integrated foundation year"],
  foundation_available: [ENTRY_ROUTE_LABELS.foundation_available, "Degree with foundation year available", "Foundation available"],
};
const SUBJECT_NAMES = Object.fromEntries(SUBJECT_KEYS.map((key) => [key, [SUBJECTS[key].label]])) as unknown as Record<SubjectKey, readonly string[]>;

const level = z.preprocess(lookup(LEVEL_NAMES), z.enum(LEVELS, { message: `Use one of: ${LEVELS.join(", ")}` }));
const subject = z.preprocess(lookup(SUBJECT_NAMES), z.enum(SUBJECT_KEYS, { message: `Use one of: ${SUBJECT_KEYS.join(", ")}` }).nullable());
const entryRoute = z.preprocess(lookup(ROUTE_NAMES), z.enum(ENTRY_ROUTES, { message: "Use Direct entry, Includes foundation year or Foundation year available" }).nullable());
const currency = z.preprocess(
  (value) => asText(value as CellValue).toUpperCase() || null,
  z.enum(FEE_CURRENCIES, { message: `Use one of: ${FEE_CURRENCIES.join(", ")}` }).nullable(),
);

/** "9", "9, 1", "Sep; Jan" → [1, 9]. */
const intakes = z.preprocess(
  (value) => {
    if (typeof value === "number") return [value];
    const text = asText(value as CellValue);
    if (text === "") return [];
    return text.split(/[,;/\s]+/).filter(Boolean).map((token) => {
      const month = MONTHS.findIndex((name) => token.toLowerCase().startsWith(name.toLowerCase()));
      return /^\d+$/.test(token) ? Number(token) : month >= 0 ? month + 1 : token;
    });
  },
  z
    .array(z.number({ message: "Use month numbers like 9 or names like Sep" }).int().min(1, "Months are 1 to 12").max(12, "Months are 1 to 12"))
    .max(12)
    .transform((months) => [...new Set(months)].sort((a, b) => a - b)),
);

const features = z.preprocess(
  (value) =>
    asText(value as CellValue)
      .split(";")
      .map((feature) => feature.trim())
      .filter(Boolean),
  z.array(z.string().max(120, "Keep each feature under 120 characters")).max(10, "Up to 10 features, separated by ;"),
);

// ─── Row schemas ───────────────────────────────────────────────────────────

const universityRow = z
  .object({
    "University name": requiredText(2, 200),
    Country: country,
    City: optionalText(100),
    Website: optionalUrl(webUrl),
    "Ranking source": optionalText(60),
    "Ranking year": optionalNumber((n) => n.int("Use a whole year").min(2000, "Use a year from 2000").max(2100, "Use a year before 2100")),
    Rank: optionalNumber((n) => n.int("Use a whole number").min(1, "Rank starts at 1").max(5000, "Rank up to 5000")),
    "Internal notes": optionalText(2000),
    "Pathway provider": nullableText(120),
    "Commission %": optionalNumber((n) => n.min(0, "0 to 100").max(100, "0 to 100 (enter 12 for 12%)")),
    Partner: optionalBoolean,
    Active: requiredBoolean,
  } satisfies Record<UniversityHeader, z.ZodType>)
  .superRefine((row, ctx) => {
    const ranking = [row["Ranking source"], row["Ranking year"], row.Rank];
    const given = ranking.filter((value) => value !== "" && value !== null).length;
    if (given > 0 && given < 3) {
      for (const column of ["Ranking source", "Ranking year", "Rank"] as const) {
        if (row[column] === "" || row[column] === null) ctx.addIssue({ code: "custom", path: [column], message: "Fill in ranking source, year and rank together, or leave all three blank" });
      }
    }
    if (row["Ranking source"] && row["Ranking source"].length < 2) ctx.addIssue({ code: "custom", path: ["Ranking source"], message: "At least 2 characters" });
  });

function courseRow(today: string) {
  return z
    .object({
      "University name": requiredText(2, 200),
      Country: country,
      "Course name": requiredText(2, 200),
      Level: level,
      Subject: subject,
      "Duration (months)": z.preprocess(asNumber, z.number({ message: "Enter the length in months, e.g. 36" }).int("Use whole months").min(1, "1 to 96 months").max(96, "1 to 96 months")),
      "Intakes (months, e.g. 9)": intakes,
      "Tuition per year (international)": optionalNumber((n) => n.min(0, "Can't be negative").max(MAX_TUITION_MINOR / 100, "That fee is too large")),
      Currency: currency,
      "Academic year": z.preprocess((value) => asText(value as CellValue) || null, academicYear.nullable()),
      "Fee source URL": optionalUrl(httpsUrl),
      "Fee checked on": optionalDate,
      "IELTS overall": optionalNumber(() => ielts),
      "English note": optionalText(300),
      "Min percent (Pakistan)": optionalNumber((n) => n.min(0, "0 to 100").max(100, "0 to 100")),
      "Academic entry note": optionalText(300),
      Deadline: optionalDate,
      "Course URL": z.preprocess((value) => asText(value as CellValue), z.string().min(1, "Required").pipe(webUrl)),
      "Internal notes": optionalText(2000),
      Active: requiredBoolean,
      "Entry route": entryRoute,
      "Qualification type": nullableText(60),
      Campus: optionalText(120),
      "Course features": features,
      x_UKPRN: nullableText(60),
      x_course_id: nullableText(120),
      x_ucas_code: nullableText(60),
    } satisfies Record<CourseHeader, z.ZodType>)
    .superRefine((row, ctx) => {
      // UNI-02: a fee always comes with its currency, year, source page and checked date.
      if (row["Tuition per year (international)"] === null) return;
      const needed = [
        ["Currency", row.Currency],
        ["Academic year", row["Academic year"]],
        ["Fee source URL", row["Fee source URL"]],
        ["Fee checked on", row["Fee checked on"]],
      ] as const;
      for (const [column, value] of needed) if (value === null) ctx.addIssue({ code: "custom", path: [column], message: "Required when a tuition fee is given" });
      const checked = row["Fee checked on"];
      if (checked && checked > today) ctx.addIssue({ code: "custom", path: ["Fee checked on"], message: "Can't be in the future: use the day the fee was checked" });
    });
}

// ─── Parsed rows ───────────────────────────────────────────────────────────

export type ParsedUniversity = {
  row: number;
  key: string;
  name: string;
  country: string;
  city: string;
  website: string | null;
  ranking: { source: string; year: number; rank: number } | null;
  internal: { notes: string; pathwayProvider: string | null; commissionPercent: number | null; partner: boolean };
  active: boolean;
};

export type ParsedCourse = {
  row: number;
  universityKey: string;
  universityName: string;
  country: string;
  name: string;
  level: Level;
  subject: SubjectKey | null;
  durationMonths: number;
  intakes: number[];
  tuition: { amountMinor: number; currency: FeeCurrency; academicYear: string; sourceUrl: string; verifiedOn: string } | null;
  english: { ielts: number | null; note: string };
  academic: { minPercent: number | null; note: string };
  deadline: string | null;
  courseUrl: string;
  internalNotes: string;
  active: boolean;
  entryRoute: EntryRoute | null;
  qualificationType: string | null;
  campus: string;
  features: string[];
  externalIds: { ukprn: string | null; courseId: string | null; ucasCode: string | null };
  externalKey: string | null;
  /** Staff only: why the file's fee (if any) is held back from students; null = nothing held back. */
  feeReviewNote: string | null;
};

export type ParsedCatalogue = {
  universities: ParsedUniversity[];
  courses: ParsedCourse[];
  /** Row and file problems: rows with an issue are left out of `universities` / `courses`. */
  issues: ImportIssue[];
  /** Things worth knowing that don't stop the import. */
  notices: string[];
  rowCounts: { universities: number; courses: number };
};

/** Name match: case, spacing and curly apostrophes don't matter. */
export function normaliseName(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(/[‘’`]/g, "'").replace(/\s+/g, " ").trim();
}

export function universityKey(name: string, countryCode: string): string {
  return `${countryCode.toUpperCase()}|${normaliseName(name)}`;
}

/** Courses with a course ID match on it; the UKPRN (or university) keeps IDs from different providers apart. */
export function externalKeyOf(universityKeyValue: string, ids: ParsedCourse["externalIds"]): string | null {
  if (!ids.courseId) return null;
  return ids.ukprn ? `ukprn:${ids.ukprn}|${ids.courseId}` : `uni:${universityKeyValue}|${ids.courseId}`;
}

const normaliseHeader = (header: string) => header.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

type HeaderMap = { columns: Map<string, number>; issues: ImportIssue[]; ignored: string[] };

function mapHeaders(sheet: ImportSheet, header: SheetRow | undefined, columns: readonly ImportColumn[]): HeaderMap {
  const issues: ImportIssue[] = [];
  const found = new Map<string, number>();
  (header?.cells ?? []).forEach((value, index) => {
    const text = normaliseHeader(asText(value));
    if (text && !found.has(text)) found.set(text, index);
  });
  const result = new Map<string, number>();
  const used = new Set<number>();
  for (const column of columns) {
    const names = [column.header, ...(column.aliases ?? [])].map(normaliseHeader);
    const index = names.map((name) => found.get(name)).find((value) => value !== undefined);
    if (index !== undefined) {
      result.set(column.header, index);
      used.add(index);
    } else if (column.required) issues.push({ sheet, row: header?.row ?? 1, label: "Header row", column: column.header, message: `The ${sheet} sheet needs a "${column.header}" column. Download the template for the exact headers.` });
  }
  const ignored = [...found.entries()].filter(([name, index]) => !used.has(index) && !name.startsWith("x_")).map(([name]) => name);
  return { columns: result, issues, ignored };
}

function rowValues(row: SheetRow, columns: Map<string, number>): Record<string, CellValue> {
  const values: Record<string, CellValue> = {};
  for (const [header, index] of columns) values[header] = row.cells[index] ?? null;
  return values;
}

const isBlank = (row: SheetRow) => row.cells.every((value) => value === null || asText(value) === "");

function issuesFrom(sheet: ImportSheet, row: number, label: string, error: z.ZodError): ImportIssue[] {
  return error.issues.map((issue) => ({ sheet, row, label, column: typeof issue.path[0] === "string" ? issue.path[0] : null, message: issue.message }));
}

function findSheet(workbook: Workbook, name: string): SheetRow[] | undefined {
  for (const [sheetName, rows] of workbook) if (sheetName.trim().toLowerCase() === name.toLowerCase()) return rows;
  return undefined;
}

// ─── Fees the collector isn't sure of never reach students ─────────────────

const FEE_COLUMNS = ["Tuition per year (international)", "Currency", "Academic year", "Fee source URL", "Fee checked on"] as const;

/** Rows the collector listed in NeedsReview, by course ID and by course name + page, each with its issues. */
function needsReviewIndex(workbook: Workbook): { index: Map<string, Set<string>>; issues: ImportIssue[] } {
  const index = new Map<string, Set<string>>();
  const sheet = findSheet(workbook, NEEDS_REVIEW_SHEET);
  if (!sheet) return { index, issues: [] };
  const header = mapHeaders(NEEDS_REVIEW_SHEET, sheet[0], NEEDS_REVIEW_COLUMNS);
  // A NeedsReview sheet we can't read must not let flagged fees through: stop the import.
  if (header.issues.length > 0) return { index, issues: header.issues };
  for (const row of sheet.slice(1)) {
    const values = rowValues(row, header.columns);
    const university = asText(values["University name"]);
    const issue = asText(values.Issue);
    if (!university || !issue) continue;
    for (const key of reviewKeys(university, asText(values["Course name"]), asText(values["Course URL"]), asText(values.x_course_id))) {
      const found = index.get(key) ?? new Set<string>();
      found.add(issue);
      index.set(key, found);
    }
  }
  return { index, issues: [] };
}

function reviewKeys(university: string, course: string, url: string, courseId: string): string[] {
  const uni = normaliseName(university);
  const keys: string[] = [];
  if (courseId) keys.push(`id:${uni}|${courseId}`);
  if (course) keys.push(`name:${uni}|${normaliseName(course)}|${url.trim()}`);
  return keys;
}

/**
 * Why this row's fee may not reach students, from the collector's own flags: a status other than
 * "ok" (needs review, a fee for an earlier year, fee year not stated…), a fee not marked verified,
 * or a listing in the NeedsReview sheet. Empty = the fee can be shown.
 */
function feeFlags(values: Record<string, CellValue>, collector: Map<string, number>, row: SheetRow, review: Map<string, Set<string>>): string[] {
  const flags: string[] = [];
  const status = collector.has("x_status") ? asText(row.cells[collector.get("x_status")!] ?? null) : "";
  if (status && status.toLowerCase() !== "ok") flags.push(`collector status "${status}"`);
  const hasFee = asText(values["Tuition per year (international)"] ?? null) !== "";
  if (hasFee && collector.has("x_fee_verified") && asText(row.cells[collector.get("x_fee_verified")!] ?? null).toLowerCase() !== "yes") flags.push("fee not marked verified for the current year");
  const listed = new Set<string>();
  for (const key of reviewKeys(asText(values["University name"] ?? null), asText(values["Course name"] ?? null), asText(values["Course URL"] ?? null), asText(values.x_course_id ?? null))) {
    for (const issue of review.get(key) ?? []) listed.add(issue);
  }
  if (listed.size > 0) flags.push(`listed in NeedsReview (${[...listed].sort().join("; ")})`);
  return flags;
}

function heldFeeNote(values: Record<string, CellValue>, flags: readonly string[]): string {
  const amount = asText(values["Tuition per year (international)"] ?? null);
  const year = asText(values["Academic year"] ?? null);
  const source = asText(values["Fee source URL"] ?? null);
  const held = amount ? ` The file had ${amount} ${asText(values.Currency ?? null)} for ${year || "a year not stated"}${source ? ` (${source})` : ""}.` : "";
  return `Fee not shown to students: ${flags.join("; ")}.${held}`.replace(/\s+/g, " ").slice(0, 1_000);
}

/** Workbook → validated rows. `today` (YYYY-MM-DD) stops fee dates in the future. */
export function parseCatalogue(workbook: Workbook, today: string): ParsedCatalogue {
  const issues: ImportIssue[] = [];
  const notices: string[] = [];
  const universities: ParsedUniversity[] = [];
  const courses: ParsedCourse[] = [];
  const universitySheet = findSheet(workbook, UNIVERSITIES_SHEET);
  const courseSheet = findSheet(workbook, COURSES_SHEET);
  if (!universitySheet && !courseSheet) {
    issues.push({ sheet: "File", row: null, label: "Workbook", column: null, message: `The file needs a sheet called "${UNIVERSITIES_SHEET}" and/or one called "${COURSES_SHEET}". Download the template to start.` });
    return { universities, courses, issues, notices, rowCounts: { universities: 0, courses: 0 } };
  }

  const universityRows = (universitySheet ?? []).slice(1).filter((row) => !isBlank(row));
  const courseRows = (courseSheet ?? []).slice(1).filter((row) => !isBlank(row));
  if (universityRows.length > MAX_IMPORT_UNIVERSITIES) issues.push({ sheet: UNIVERSITIES_SHEET, row: null, label: "Sheet", column: null, message: `Up to ${MAX_IMPORT_UNIVERSITIES.toLocaleString("en-GB", { maximumFractionDigits: 0 })} universities per file.` });
  if (courseRows.length > MAX_IMPORT_COURSES) issues.push({ sheet: COURSES_SHEET, row: null, label: "Sheet", column: null, message: `Up to ${MAX_IMPORT_COURSES.toLocaleString("en-GB", { maximumFractionDigits: 0 })} courses per file; split it into several files.` });
  if (issues.length > 0) return { universities, courses, issues, notices, rowCounts: { universities: universityRows.length, courses: courseRows.length } };

  if (universitySheet) {
    const header = mapHeaders(UNIVERSITIES_SHEET, universitySheet[0], UNIVERSITY_COLUMNS);
    issues.push(...header.issues);
    if (header.ignored.length > 0) notices.push(`Universities: ignored column${header.ignored.length === 1 ? "" : "s"} ${header.ignored.map((name) => `"${name}"`).join(", ")}.`);
    if (header.issues.length === 0) {
      for (const row of universityRows) {
        const values = rowValues(row, header.columns);
        const label = asText(values["University name"]) || `Row ${row.row}`;
        const parsed = universityRow.safeParse(values);
        if (!parsed.success) {
          issues.push(...issuesFrom(UNIVERSITIES_SHEET, row.row, label, parsed.error));
          continue;
        }
        const data = parsed.data;
        universities.push({
          row: row.row,
          key: universityKey(data["University name"], data.Country),
          name: data["University name"],
          country: data.Country,
          city: data.City,
          website: data.Website,
          ranking: data["Ranking source"] && data["Ranking year"] !== null && data.Rank !== null ? { source: data["Ranking source"], year: data["Ranking year"], rank: data.Rank } : null,
          internal: { notes: data["Internal notes"], pathwayProvider: data["Pathway provider"], commissionPercent: data["Commission %"], partner: data.Partner },
          active: data.Active,
        });
      }
    }
  }

  let feesHeld = 0;
  if (courseSheet) {
    const header = mapHeaders(COURSES_SHEET, courseSheet[0], COURSE_COLUMNS);
    const collector = mapHeaders(COURSES_SHEET, courseSheet[0], COLLECTOR_COLUMNS).columns;
    const review = needsReviewIndex(workbook);
    issues.push(...review.issues);
    issues.push(...header.issues);
    if (header.ignored.length > 0) notices.push(`Courses: ignored column${header.ignored.length === 1 ? "" : "s"} ${header.ignored.map((name) => `"${name}"`).join(", ")}.`);
    if (header.issues.length === 0 && review.issues.length === 0) {
      const schema = courseRow(today);
      for (const row of courseRows) {
        let values = rowValues(row, header.columns);
        // A fee the collector flagged is dropped before validation: the course imports with no fee.
        const flags = feeFlags(values, collector, row, review.index);
        const feeReviewNote = flags.length > 0 ? heldFeeNote(values, flags) : null;
        if (feeReviewNote) {
          if (asText(values["Tuition per year (international)"] ?? null)) feesHeld += 1;
          values = { ...values, ...Object.fromEntries(FEE_COLUMNS.map((column) => [column, null])) };
        }
        const label = [asText(values["University name"]), asText(values["Course name"])].filter(Boolean).join(": ") || `Row ${row.row}`;
        const parsed = schema.safeParse(values);
        if (!parsed.success) {
          issues.push(...issuesFrom(COURSES_SHEET, row.row, label, parsed.error));
          continue;
        }
        const data = parsed.data;
        const key = universityKey(data["University name"], data.Country);
        const amount = data["Tuition per year (international)"];
        const externalIds = { ukprn: data.x_UKPRN, courseId: data.x_course_id, ucasCode: data.x_ucas_code };
        courses.push({
          row: row.row,
          universityKey: key,
          universityName: data["University name"],
          country: data.Country,
          name: data["Course name"],
          // QA 17 Dec: an MEng, MSci, MPharm… filed as a bachelor's or master's is an integrated master's
          // (by its qualification type, or the "integrated master's" feature on Discover Uni rows),
          // except a Scottish MA, which is a first degree, and a Master's of two years or less (R155).
          level: isIntegratedMasters({ level: data.Level, qualificationType: data["Qualification type"], features: data["Course features"], name: data["Course name"], durationMonths: data["Duration (months)"] })
            ? "integrated_masters"
            : data.Level,
          subject: data.Subject,
          durationMonths: data["Duration (months)"],
          intakes: data["Intakes (months, e.g. 9)"],
          tuition:
            amount !== null && data.Currency && data["Academic year"] && data["Fee source URL"] && data["Fee checked on"]
              ? { amountMinor: Math.round(amount * 100), currency: data.Currency, academicYear: data["Academic year"], sourceUrl: data["Fee source URL"], verifiedOn: data["Fee checked on"] }
              : null,
          english: { ielts: data["IELTS overall"], note: data["English note"] },
          academic: { minPercent: data["Min percent (Pakistan)"], note: data["Academic entry note"] },
          deadline: data.Deadline,
          courseUrl: data["Course URL"],
          internalNotes: data["Internal notes"],
          active: data.Active,
          entryRoute: data["Entry route"],
          qualificationType: data["Qualification type"],
          campus: data.Campus,
          features: data["Course features"],
          externalIds,
          externalKey: externalKeyOf(key, externalIds),
          feeReviewNote,
        });
      }
    }
  }

  const noSubject = courses.filter((course) => course.subject === null).length;
  if (noSubject > 0) notices.push(`${noSubject.toLocaleString("en-GB", { maximumFractionDigits: 0 })} course${noSubject === 1 ? " has" : "s have"} no subject: they only show when a student doesn't pick a subject.`);
  const noFee = courses.filter((course) => course.tuition === null).length;
  if (noFee > 0) notices.push(`${noFee.toLocaleString("en-GB", { maximumFractionDigits: 0 })} course${noFee === 1 ? " has" : "s have"} no fee in the file: students see "check current fee".`);
  if (feesHeld > 0) notices.push(`${feesHeld.toLocaleString("en-GB", { maximumFractionDigits: 0 })} fee${feesHeld === 1 ? " is" : "s are"} held back from students because the collector flagged ${feesHeld === 1 ? "it" : "them"} (needs review, a fee for an earlier year, or fee year not stated). Those courses import with no fee; the reason is in the staff-only fee review note.`);
  const inactive = courses.filter((course) => !course.active).length;
  if (inactive > 0) notices.push(`${inactive.toLocaleString("en-GB", { maximumFractionDigits: 0 })} course${inactive === 1 ? " is" : "s are"} marked Active = FALSE and stay hidden from students.`);
  return { universities, courses, issues, notices, rowCounts: { universities: universityRows.length, courses: courseRows.length } };
}

// ─── Plan: compare with the database ───────────────────────────────────────

export type ExistingUniversity = {
  _id: string;
  name: string;
  country: string;
  city: string;
  website: string | null;
  rankings: { source: string; year: number; rank: number }[];
  internal: { notes: string; pathwayProvider: string | null; commissionPercent: number | null; partner: boolean };
  active: boolean;
};

export type ExistingCourse = {
  _id: string;
  universityId: string;
  name: string;
  level: Level;
  subject: SubjectKey | null;
  durationMonths: number;
  intakes: number[];
  tuition: { amountMinor: number; currency: FeeCurrency; academicYear: string; sourceUrl: string; verifiedOn: Date } | null;
  english?: { ielts: number | null; note: string };
  academic?: { minPercent: number | null; note: string };
  deadline: string | null;
  courseUrl: string;
  internalNotes: string;
  active: boolean;
  entryRoute?: EntryRoute | null;
  qualificationType?: string | null;
  campus?: string;
  features?: string[];
  externalIds?: { ukprn: string | null; courseId: string | null; ucasCode: string | null };
  externalKey?: string | null;
  feeReviewNote?: string | null;
};

export type UniversityFields = Omit<ExistingUniversity, "_id">;
/** What an import writes on a course (the university's id, name and place are filled in when applied). */
export type CourseFields = {
  name: string;
  level: Level;
  subject: SubjectKey | null;
  durationMonths: number;
  intakes: number[];
  tuition: { amountMinor: number; currency: FeeCurrency; academicYear: string; sourceUrl: string; verifiedOn: Date } | null;
  english: { ielts: number | null; note: string };
  academic: { minPercent: number | null; note: string };
  deadline: string | null;
  courseUrl: string;
  internalNotes: string;
  active: boolean;
  entryRoute: EntryRoute | null;
  qualificationType: string | null;
  campus: string;
  features: string[];
  externalIds?: { ukprn: string | null; courseId: string | null; ucasCode: string | null };
  externalKey?: string | null;
  feeReviewNote: string | null;
};

export type UniversityOp =
  | { kind: "insert"; key: string; id: string; doc: UniversityFields }
  | { kind: "update"; key: string; id: string; set: Partial<UniversityFields>; placeChanged: boolean };
export type CourseOp =
  | { kind: "insert"; id: string; universityKey: string; doc: CourseFields }
  | { kind: "update"; id: string; universityKey: string; set: Partial<CourseFields> & { universityId?: string } };

export type RowStatus = "new" | "updated" | "unchanged" | "error";
export type RowResult = { sheet: typeof UNIVERSITIES_SHEET | typeof COURSES_SHEET; row: number; label: string; status: RowStatus; changes: string[] };
export type StatusCounts = Record<RowStatus, number>;

export type ImportPlan = {
  universityOps: UniversityOp[];
  courseOps: CourseOp[];
  rows: RowResult[];
  issues: ImportIssue[];
  notices: string[];
  counts: { universities: StatusCounts; courses: StatusCounts };
};

const emptyCounts = (): StatusCounts => ({ new: 0, updated: 0, unchanged: 0, error: 0 });

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function diff<T extends Record<string, unknown>>(next: T, current: Partial<Record<keyof T, unknown>>): (keyof T)[] {
  return (Object.keys(next) as (keyof T)[]).filter((key) => !sameValue(next[key], current[key]));
}

function mergeRankings(existing: UniversityFields["rankings"], ranking: ParsedUniversity["ranking"]): UniversityFields["rankings"] {
  if (!ranking) return existing.map((entry) => ({ source: entry.source, year: entry.year, rank: entry.rank }));
  const others = existing.filter((entry) => !(entry.source.toLowerCase() === ranking.source.toLowerCase() && entry.year === ranking.year)).map((entry) => ({ source: entry.source, year: entry.year, rank: entry.rank }));
  // Up to 5 rankings (the form's limit): keep the most recent.
  return [...others, ranking].sort((a, b) => b.year - a.year || a.source.localeCompare(b.source)).slice(0, 5);
}

/** The comparable shape of an existing course (dates as YYYY-MM-DD, defaults filled). */
function comparableCourse(course: ExistingCourse): Record<string, unknown> {
  return {
    name: course.name,
    level: course.level,
    subject: course.subject ?? null,
    durationMonths: course.durationMonths,
    intakes: [...course.intakes].sort((a, b) => a - b),
    tuition: course.tuition ? { amountMinor: course.tuition.amountMinor, currency: course.tuition.currency, academicYear: course.tuition.academicYear, sourceUrl: course.tuition.sourceUrl, verifiedOn: course.tuition.verifiedOn.toISOString().slice(0, 10) } : null,
    english: { ielts: course.english?.ielts ?? null, note: course.english?.note ?? "" },
    academic: { minPercent: course.academic?.minPercent ?? null, note: course.academic?.note ?? "" },
    deadline: course.deadline ?? null,
    courseUrl: course.courseUrl,
    internalNotes: course.internalNotes ?? "",
    active: course.active,
    entryRoute: course.entryRoute ?? null,
    qualificationType: course.qualificationType ?? null,
    campus: course.campus ?? "",
    features: course.features ?? [],
    externalIds: { ukprn: course.externalIds?.ukprn ?? null, courseId: course.externalIds?.courseId ?? null, ucasCode: course.externalIds?.ucasCode ?? null },
    externalKey: course.externalKey ?? null,
    feeReviewNote: course.feeReviewNote ?? null,
  };
}

function comparableParsed(course: ParsedCourse): Record<string, unknown> {
  // Row number and university identity aren't course fields: leave them out of the comparison.
  const fields: Record<string, unknown> = { ...course };
  for (const key of ["row", "universityKey", "universityName", "country"] as const) delete fields[key];
  // A row without a course ID keeps whatever IDs the course already has.
  if (!course.externalKey) {
    delete fields.externalIds;
    delete fields.externalKey;
  }
  return fields;
}

function toCourseFields(comparable: Record<string, unknown>, keys?: readonly string[]): Partial<CourseFields> {
  const picked = keys ? Object.fromEntries(keys.map((key) => [key, comparable[key]])) : { ...comparable };
  const tuition = picked.tuition as (Omit<NonNullable<ParsedCourse["tuition"]>, never> | null | undefined);
  if (tuition) picked.tuition = { ...tuition, verifiedOn: new Date(`${tuition.verifiedOn}T00:00:00Z`) };
  return picked as Partial<CourseFields>;
}

const FIELD_LABELS: Record<string, string> = {
  name: "name",
  city: "city",
  website: "website",
  rankings: "ranking",
  internal: "internal fields",
  active: "active",
  level: "level",
  subject: "subject",
  durationMonths: "duration",
  intakes: "intakes",
  tuition: "fee",
  english: "English requirement",
  academic: "academic requirement",
  deadline: "deadline",
  courseUrl: "course URL",
  internalNotes: "internal notes",
  entryRoute: "entry route",
  qualificationType: "qualification type",
  campus: "campus",
  features: "features",
  externalIds: "external IDs",
  externalKey: "external IDs",
  feeReviewNote: "fee review note",
  universityId: "university",
};

const labelChanges = (keys: readonly string[]) => [...new Set(keys.map((key) => FIELD_LABELS[key] ?? key))];

/**
 * Compares the parsed rows with the database. Universities match on name + country; courses on
 * their external ID when there is one, otherwise university + course name + level. Ambiguous
 * matches and duplicates inside the file become row errors, so nothing is ever duplicated.
 */
export function planImport(
  parsed: ParsedCatalogue,
  existing: { universities: readonly ExistingUniversity[]; courses: readonly ExistingCourse[] },
  newId: () => string,
): ImportPlan {
  const issues: ImportIssue[] = [...parsed.issues];
  const rows: RowResult[] = [];
  const counts = { universities: emptyCounts(), courses: emptyCounts() };
  const universityOps: UniversityOp[] = [];
  const courseOps: CourseOp[] = [];
  const addIssue = (issue: ImportIssue) => issues.push(issue);

  for (const issue of parsed.issues) {
    if (issue.row === null || issue.sheet === "File" || issue.sheet === NEEDS_REVIEW_SHEET || issue.label === "Header row") continue;
    if (rows.some((row) => row.sheet === issue.sheet && row.row === issue.row)) continue;
    rows.push({ sheet: issue.sheet, row: issue.row, label: issue.label, status: "error", changes: [] });
    counts[issue.sheet === UNIVERSITIES_SHEET ? "universities" : "courses"].error += 1;
  }
  const fail = (sheet: typeof UNIVERSITIES_SHEET | typeof COURSES_SHEET, row: number, label: string, column: string | null, message: string) => {
    addIssue({ sheet, row, label, column, message });
    rows.push({ sheet, row, label, status: "error", changes: [] });
    counts[sheet === UNIVERSITIES_SHEET ? "universities" : "courses"].error += 1;
  };

  // Existing universities by key (two with the same name in one country is ambiguous).
  const existingByKey = new Map<string, ExistingUniversity[]>();
  for (const university of existing.universities) {
    const key = universityKey(university.name, university.country);
    existingByKey.set(key, [...(existingByKey.get(key) ?? []), university]);
  }

  /** Resolved universities: key → id (null = being created now) and website, for course rows. */
  const resolved = new Map<string, { id: string; website: string | null; sheetRow: number | null }>();
  const failedKeys = new Map<string, number>();
  const seenUniversity = new Map<string, number>();

  for (const university of parsed.universities) {
    const label = university.name;
    const earlier = seenUniversity.get(university.key);
    if (earlier !== undefined) {
      fail(UNIVERSITIES_SHEET, university.row, label, "University name", `Same university and country as row ${earlier}.`);
      continue;
    }
    seenUniversity.set(university.key, university.row);
    const matches = existingByKey.get(university.key) ?? [];
    if (matches.length > 1) {
      failedKeys.set(university.key, university.row);
      fail(UNIVERSITIES_SHEET, university.row, label, "University name", `${matches.length} universities called "${university.name}" in ${university.country} already exist. Merge them in Admin first.`);
      continue;
    }
    const current = matches[0];
    if (!current) {
      const id = newId();
      const doc: UniversityFields = { name: university.name, country: university.country, city: university.city, website: university.website, rankings: university.ranking ? [university.ranking] : [], internal: university.internal, active: university.active };
      universityOps.push({ kind: "insert", key: university.key, id, doc });
      resolved.set(university.key, { id, website: university.website, sheetRow: university.row });
      rows.push({ sheet: UNIVERSITIES_SHEET, row: university.row, label, status: "new", changes: [] });
      counts.universities.new += 1;
      continue;
    }
    const next = { name: university.name, city: university.city, website: university.website, rankings: mergeRankings(current.rankings ?? [], university.ranking), internal: university.internal, active: university.active };
    const now = {
      name: current.name,
      city: current.city ?? "",
      website: current.website ?? null,
      rankings: (current.rankings ?? []).map((entry) => ({ source: entry.source, year: entry.year, rank: entry.rank })),
      internal: { notes: current.internal?.notes ?? "", pathwayProvider: current.internal?.pathwayProvider ?? null, commissionPercent: current.internal?.commissionPercent ?? null, partner: current.internal?.partner ?? false },
      active: current.active,
    };
    // Rankings compare regardless of order.
    const sortRankings = (list: UniversityFields["rankings"]) => [...list].sort((a, b) => b.year - a.year || a.source.localeCompare(b.source));
    const changed = diff({ ...next, rankings: sortRankings(next.rankings) }, { ...now, rankings: sortRankings(now.rankings) });
    resolved.set(university.key, { id: current._id, website: university.website, sheetRow: university.row });
    if (changed.length === 0) {
      rows.push({ sheet: UNIVERSITIES_SHEET, row: university.row, label, status: "unchanged", changes: [] });
      counts.universities.unchanged += 1;
      continue;
    }
    const set = Object.fromEntries(changed.map((key) => [key, next[key]])) as Partial<UniversityFields>;
    universityOps.push({ kind: "update", key: university.key, id: current._id, set, placeChanged: changed.includes("name") || changed.includes("city") });
    rows.push({ sheet: UNIVERSITIES_SHEET, row: university.row, label, status: "updated", changes: labelChanges(changed as string[]) });
    counts.universities.updated += 1;
  }
  // University rows that failed validation: their courses wait until the row is fixed.
  const failedUniversityRows = new Map<string, number>();
  for (const issue of parsed.issues) {
    if (issue.sheet !== UNIVERSITIES_SHEET || issue.row === null) continue;
    failedUniversityRows.set(normaliseName(issue.label), issue.row);
  }

  // Existing courses.
  const byExternalKey = new Map<string, ExistingCourse>();
  const byNameKey = new Map<string, ExistingCourse[]>();
  for (const course of existing.courses) {
    if (course.externalKey) byExternalKey.set(course.externalKey, course);
    const key = `${course.universityId}|${normaliseName(course.name)}|${course.level}`;
    byNameKey.set(key, [...(byNameKey.get(key) ?? []), course]);
  }

  const seenExternal = new Map<string, number>();
  const seenNameKey = new Map<string, number>();
  const claimed = new Map<string, number>();

  for (const course of parsed.courses) {
    const label = `${course.universityName}: ${course.name}`;
    let university = resolved.get(course.universityKey);
    if (!university) {
      const failedRow = failedKeys.get(course.universityKey) ?? failedUniversityRows.get(normaliseName(course.universityName));
      if (failedRow !== undefined) {
        fail(COURSES_SHEET, course.row, label, "University name", `Fix the university first (Universities row ${failedRow}).`);
        continue;
      }
      const matches = existingByKey.get(course.universityKey) ?? [];
      if (matches.length > 1) {
        fail(COURSES_SHEET, course.row, label, "University name", `${matches.length} universities called "${course.universityName}" in ${course.country} already exist. Merge them in Admin first.`);
        continue;
      }
      const only = matches[0];
      if (!only) {
        fail(COURSES_SHEET, course.row, label, "University name", `No university "${course.universityName}" in ${course.country}: add it to the Universities sheet.`);
        continue;
      }
      university = { id: only._id, website: only.website ?? null, sheetRow: null };
      resolved.set(course.universityKey, university);
    }
    if (course.tuition && !isUniversitySource(course.tuition.sourceUrl, university.website)) {
      fail(COURSES_SHEET, course.row, label, "Fee source URL", `The fee source must be the university's own website: use a page on ${siteHost(university.website)}.`);
      continue;
    }

    // Duplicates inside the file.
    const nameKey = `${course.universityKey}|${normaliseName(course.name)}|${course.level}`;
    if (course.externalKey) {
      const earlier = seenExternal.get(course.externalKey);
      if (earlier !== undefined) {
        fail(COURSES_SHEET, course.row, label, "x_course_id", `Same course ID as row ${earlier}.`);
        continue;
      }
      seenExternal.set(course.externalKey, course.row);
    } else {
      const earlier = seenNameKey.get(nameKey);
      if (earlier !== undefined) {
        fail(COURSES_SHEET, course.row, label, "Course name", `Same university, course name and level as row ${earlier}. Add x_course_id to tell them apart.`);
        continue;
      }
      seenNameKey.set(nameKey, course.row);
    }

    // Match: external ID first, otherwise university + name + level.
    let current: ExistingCourse | undefined = course.externalKey ? byExternalKey.get(course.externalKey) : undefined;
    if (!current) {
      const named = (level: Level) => (byNameKey.get(`${university.id}|${normaliseName(course.name)}|${level}`) ?? []).filter((candidate) => !course.externalKey || !candidate.externalKey);
      let candidates = named(course.level);
      // R155: until this rule, a short Master's (e.g. a 2-year MArch) was saved as an Integrated Master's.
      // Move that course to Master's instead of adding a second copy.
      if (candidates.length === 0 && course.level === "masters") {
        candidates = named("integrated_masters").filter((candidate) => !claimed.has(candidate._id) && !isIntegratedMasters({ ...candidate, level: "masters", qualificationType: candidate.qualificationType ?? null, features: candidate.features ?? [] }));
      }
      if (candidates.length > 1) {
        fail(COURSES_SHEET, course.row, label, "Course name", `${candidates.length} courses already have this name and level at this university. Add x_course_id to say which one.`);
        continue;
      }
      current = candidates[0];
    }
    if (current) {
      const earlier = claimed.get(current._id);
      if (earlier !== undefined) {
        fail(COURSES_SHEET, course.row, label, "Course name", `Matches the same course as row ${earlier}.`);
        continue;
      }
      claimed.set(current._id, course.row);
    }

    const next = comparableParsed(course);
    if (!current) {
      courseOps.push({ kind: "insert", id: newId(), universityKey: course.universityKey, doc: toCourseFields(next) as CourseFields });
      rows.push({ sheet: COURSES_SHEET, row: course.row, label, status: "new", changes: [] });
      counts.courses.new += 1;
      continue;
    }
    const changed = diff(next, comparableCourse(current)) as string[];
    const moved = current.universityId !== university.id;
    if (changed.length === 0 && !moved) {
      rows.push({ sheet: COURSES_SHEET, row: course.row, label, status: "unchanged", changes: [] });
      counts.courses.unchanged += 1;
      continue;
    }
    courseOps.push({ kind: "update", id: current._id, universityKey: course.universityKey, set: toCourseFields(next, changed) });
    rows.push({ sheet: COURSES_SHEET, row: course.row, label, status: "updated", changes: labelChanges([...changed, ...(moved ? ["universityId"] : [])]) });
    counts.courses.updated += 1;
  }

  rows.sort((a, b) => (a.sheet === b.sheet ? a.row - b.row : a.sheet === UNIVERSITIES_SHEET ? -1 : 1));
  issues.sort((a, b) => (a.sheet === b.sheet ? (a.row ?? 0) - (b.row ?? 0) : a.sheet === "File" ? -1 : b.sheet === "File" ? 1 : a.sheet === UNIVERSITIES_SHEET ? -1 : 1));
  return { universityOps, courseOps, rows, issues, notices: parsed.notices, counts };
}
