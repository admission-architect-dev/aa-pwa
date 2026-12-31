import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { type CellValue, readXlsx, writeXlsx } from "@/lib/files/xlsx";

import { asIsoDate, type ExistingCourse, type ExistingUniversity, parseCatalogue, planImport } from "./catalogue-import";
import { COURSE_COLUMNS, COURSE_EXAMPLE, UNIVERSITY_COLUMNS, UNIVERSITY_EXAMPLE } from "./constants/catalogue-import.constants";

const TODAY = "2026-12-14";
const UNI_HEADERS = UNIVERSITY_COLUMNS.map((column) => column.header);
const COURSE_HEADERS = COURSE_COLUMNS.map((column) => column.header);

type Row = Record<string, CellValue>;
const uniRow = (extra: Row = {}): Row => ({ ...UNIVERSITY_EXAMPLE, ...extra });
const courseRow = (extra: Row = {}): Row => ({ ...COURSE_EXAMPLE, ...extra });

function workbook(universities: Row[], courses: Row[]) {
  const bytes = writeXlsx([
    { name: "Universities", header: true, rows: [UNI_HEADERS, ...universities.map((row) => UNI_HEADERS.map((header) => row[header] ?? null))] },
    { name: "Courses", header: true, rows: [COURSE_HEADERS, ...courses.map((row) => COURSE_HEADERS.map((header) => row[header] ?? null))] },
  ]);
  return readXlsx(bytes);
}

let counter = 0;
const newId = () => `id-${(counter += 1)}`;

describe("xlsx reader and writer", () => {
  it("round-trips strings, numbers, booleans, blanks and characters that need escaping", () => {
    const bytes = writeXlsx([{ name: "Data", header: true, rows: [["Name", "Fee", "Active"], ["King's <College> & Co", 18500.5, true], [null, 0, false]] }]);
    const sheet = readXlsx(bytes).get("Data");
    expect(sheet?.map((row) => row.cells)).toEqual([
      ["Name", "Fee", "Active"],
      ["King's <College> & Co", 18500.5, true],
      [null, 0, false],
    ]);
    expect(sheet?.map((row) => row.row)).toEqual([1, 2, 3]);
  });

  it("refuses files that aren't .xlsx", () => {
    expect(() => readXlsx(new TextEncoder().encode("University name,Country\n"))).toThrow(/isn't an Excel .xlsx file/);
    expect(() => readXlsx(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).toThrow();
  });

  it("reads Excel date serials as dates", () => {
    expect(asIsoDate(46327)).toBe("2026-11-01");
    expect(asIsoDate("01/11/2026")).toBe("2026-11-01");
    expect(asIsoDate("2026-11-01T00:00:00")).toBe("2026-11-01");
  });
});

describe("catalogue import: parse", () => {
  it("files MEng, MSci and MPharm courses as Integrated Master's, never MPhil or a plain BSc (QA 17 Dec)", () => {
    const parsed = parseCatalogue(
      workbook(
        [uniRow()],
        [
          courseRow({ "Course name": "MEng Civil Engineering", "Qualification type": "MEng", x_course_id: "EX-MENG" }),
          courseRow({ "Course name": "MSci Chemistry", Level: "Master's", "Qualification type": "MSci (Hons)", x_course_id: "EX-MSCI" }),
          courseRow({ "Course name": "MPharm Pharmacy", Level: "Integrated Master's", "Qualification type": "MPharm", x_course_id: "EX-MPHARM" }),
          courseRow({ "Course name": "MPhil Economics", Level: "Master's", "Qualification type": "MPhil", x_course_id: "EX-MPHIL" }),
          courseRow({ "Course name": "BSc Mathematics", "Qualification type": "BSc", x_course_id: "EX-BSC" }),
          courseRow({ "Course name": "Foundation Engineering", Level: "Foundation year", "Entry route": null, "Qualification type": "MEng", x_course_id: "EX-FY" }),
          // Discover Uni rows (18 Dec): "Degree", with the marker only in the features.
          courseRow({ "Course name": "MEng Mechanical Engineering", "Qualification type": "Degree", "Course features": "placement year option; integrated master's (undergraduate)", x_course_id: "EX-DU-MENG" }),
          courseRow({ "Course name": "BEng Mechanical Engineering", "Qualification type": "Degree", "Course features": "includes foundation year", x_course_id: "EX-DU-BENG" }),
          // Irtaza, 18 Dec: a Scottish MA is a first degree, marker or not. MArch is not an MA.
          courseRow({ "Course name": "MA(SocSci) Politics", "Qualification type": "Degree", "Course features": "integrated master's (undergraduate)", x_course_id: "EX-DU-MASOC" }),
          courseRow({ "Course name": "MArch Architecture", "Qualification type": "Degree", "Course features": "integrated master's (undergraduate)", x_course_id: "EX-DU-MARCH" }),
        ],
      ),
      TODAY,
    );
    expect(parsed.issues).toEqual([]);
    expect(parsed.courses.map((course) => course.level)).toEqual(["integrated_masters", "integrated_masters", "integrated_masters", "masters", "bachelors", "foundation", "integrated_masters", "bachelors", "bachelors", "integrated_masters"]);
  });

  it("keeps a Master's of 24 months or less under Master's, whatever its title (Irtaza, 26 Dec: 2-year MArch)", () => {
    const short = { Level: "Master's", "Duration (months)": 24 };
    const parsed = parseCatalogue(
      workbook(
        [uniRow()],
        [
          courseRow({ ...short, "Course name": "MArch Architecture (ARB/RIBA Part 2)", "Qualification type": "MArch", x_course_id: "EX-M1" }),
          courseRow({ ...short, "Course name": "MDes Design", "Duration (months)": 12, "Qualification type": "MDes", x_course_id: "EX-M2" }),
          // Longer than two years, or filed as a bachelor's: still an integrated degree.
          courseRow({ ...short, "Course name": "MArch Architecture (long)", "Duration (months)": 48, "Qualification type": "MArch", x_course_id: "EX-M3" }),
          courseRow({ ...short, "Course name": "MEng Top-up", Level: "Bachelor's", "Qualification type": "MEng", x_course_id: "EX-M4" }),
          // The source's own marker wins over the length.
          courseRow({ ...short, "Course name": "MArch Marked", "Qualification type": "MArch", "Course features": "integrated master's (undergraduate)", x_course_id: "EX-M5" }),
          courseRow({ ...short, "Course name": "Integrated Named", "Qualification type": "Integrated Master's", x_course_id: "EX-M6" }),
        ],
      ),
      TODAY,
    );
    expect(parsed.issues).toEqual([]);
    expect(parsed.courses.map((course) => course.level)).toEqual(["masters", "masters", "integrated_masters", "integrated_masters", "integrated_masters", "integrated_masters"]);
  });

  it("the template's example rows are valid, with the new levels, entry route and optional fields", () => {
    const parsed = parseCatalogue(
      workbook(
        [uniRow()],
        [
          courseRow(),
          courseRow({ "Course name": "International Foundation Year", Level: "Foundation year", "Entry route": null, x_course_id: "EX-IFY" }),
          courseRow({ "Course name": "HND Computing", Level: "HND", "Entry route": "Direct entry", "Qualification type": "HND", x_course_id: "EX-HND" }),
        ],
      ),
      TODAY,
    );
    expect(parsed.issues).toEqual([]);
    expect(parsed.universities).toHaveLength(1);
    expect(parsed.universities[0]).toMatchObject({ name: "Example University", country: "GB", ranking: { source: "QS", year: 2026, rank: 250 }, internal: { commissionPercent: 12, partner: false }, active: true });
    const [degree, ify, hnd] = parsed.courses;
    expect(degree).toMatchObject({
      level: "bachelors",
      subject: "computer-science",
      intakes: [1, 9],
      tuition: { amountMinor: 1_850_000, currency: "GBP", academicYear: "2026/27", verifiedOn: "2026-11-01" },
      entryRoute: "includes_foundation",
      qualificationType: "BSc",
      campus: "City Campus",
      features: ["placement year option", "year abroad option"],
      externalIds: { ukprn: "10000000", courseId: "EX-CS-FY", ucasCode: "G401" },
      externalKey: "ukprn:10000000|EX-CS-FY",
      active: false,
    });
    expect(ify).toMatchObject({ level: "foundation", entryRoute: null });
    expect(hnd).toMatchObject({ level: "diploma", entryRoute: "direct" });
  });

  it("row errors name the sheet, row and column, and keep the good rows", () => {
    const parsed = parseCatalogue(
      workbook(
        [uniRow(), uniRow({ "University name": "Bad Uni", Country: "XX", Active: "maybe" })],
        [
          courseRow(),
          courseRow({ "Course name": "MSc Missing Fee Source", Level: "masters", "Fee source URL": null, x_course_id: "A" }),
          courseRow({ "Course name": "MSc Future Check", Level: "masters", "Fee checked on": "2027-01-01", x_course_id: "B" }),
          courseRow({ "Course name": "MSc Bad Level", Level: "diploma of awesomeness", x_course_id: "C" }),
          courseRow({ "Course name": "MSc Bad URL", Level: "masters", "Course URL": "javascript:alert(1)", x_course_id: "D" }),
          courseRow({ "Course name": "MSc Bad Intake", Level: "masters", "Intakes (months, e.g. 9)": "13", x_course_id: "E" }),
          courseRow({ "Course name": "MSc Bad Currency", Level: "masters", Currency: "XYZ", x_course_id: "F" }),
        ],
      ),
      TODAY,
    );
    expect(parsed.universities.map((university) => university.name)).toEqual(["Example University"]);
    expect(parsed.courses.map((course) => course.name)).toEqual(["BSc Computer Science with Foundation Year"]);
    const where = parsed.issues.map((issue) => `${issue.sheet}:${issue.row}:${issue.column}`);
    expect(where).toEqual(
      expect.arrayContaining([
        "Universities:3:Country",
        "Universities:3:Active",
        "Courses:3:Fee source URL",
        "Courses:4:Fee checked on",
        "Courses:5:Level",
        "Courses:6:Course URL",
        "Courses:7:Intakes (months, e.g. 9)",
        "Courses:8:Currency",
      ]),
    );
  });

  it("accepts fees in New Zealand dollars, ringgit and lira, in any letter case", () => {
    const fees = [["NZD", 40_000], ["myr", 60_000], [" TRY ", 1_250_000.5]] as const;
    const parsed = parseCatalogue(workbook([uniRow()], fees.map(([code, fee], index) => courseRow({ Currency: code, "Tuition per year (international)": fee, x_course_id: `FX-${index}` }))), TODAY);
    expect(parsed.issues).toEqual([]);
    expect(parsed.courses.map((course) => [course.tuition?.currency, course.tuition?.amountMinor])).toEqual([["NZD", 4_000_000], ["MYR", 6_000_000], ["TRY", 125_000_050]]);
  });

  it("a missing required column stops the sheet with a clear message; other x_ columns are ignored", () => {
    const bytes = writeXlsx([{ name: "Courses", header: true, rows: [["University name", "Country", "x_anything"], ["A", "GB", "ignored"]] }]);
    const parsed = parseCatalogue(readXlsx(bytes), TODAY);
    expect(parsed.courses).toEqual([]);
    expect(parsed.issues.some((issue) => issue.column === "Course name" && /needs a "Course name" column/.test(issue.message))).toBe(true);
    expect(parsed.notices.join(" ")).not.toContain("x_anything");
  });
});

const existingUni = (extra: Partial<ExistingUniversity> = {}): ExistingUniversity => ({
  _id: "uni-1",
  name: "Example University",
  country: "GB",
  city: "Leeds",
  website: "https://www.example.ac.uk",
  rankings: [{ source: "QS", year: 2026, rank: 250 }],
  internal: { notes: "Staff only, never shown to students", pathwayProvider: null, commissionPercent: 12, partner: false },
  active: true,
  ...extra,
});

const existingCourse = (extra: Partial<ExistingCourse> = {}): ExistingCourse => ({
  _id: "course-1",
  universityId: "uni-1",
  name: "BSc Computer Science with Foundation Year",
  level: "bachelors",
  subject: "computer-science",
  durationMonths: 48,
  intakes: [1, 9],
  tuition: { amountMinor: 1_850_000, currency: "GBP", academicYear: "2026/27", sourceUrl: "https://www.example.ac.uk/fees", verifiedOn: new Date("2026-11-01T00:00:00Z") },
  english: { ielts: 6, note: "No band below 5.5" },
  academic: { minPercent: 60, note: "FSc / A levels; foundation year for lower grades" },
  deadline: "2027-06-30",
  courseUrl: "https://www.example.ac.uk/courses/computer-science-foundation",
  internalNotes: "",
  active: false,
  entryRoute: "includes_foundation",
  qualificationType: "BSc",
  campus: "City Campus",
  features: ["placement year option", "year abroad option"],
  externalIds: { ukprn: "10000000", courseId: "EX-CS-FY", ucasCode: "G401" },
  externalKey: "ukprn:10000000|EX-CS-FY",
  ...extra,
});

describe("catalogue import: plan (new / updated / unchanged / errors)", () => {
  it("a first import creates everything", () => {
    const plan = planImport(parseCatalogue(workbook([uniRow()], [courseRow()]), TODAY), { universities: [], courses: [] }, newId);
    expect(plan.counts).toEqual({ universities: { new: 1, updated: 0, unchanged: 0, error: 0 }, courses: { new: 1, updated: 0, unchanged: 0, error: 0 } });
    expect(plan.universityOps[0]).toMatchObject({ kind: "insert", doc: { name: "Example University", rankings: [{ source: "QS", year: 2026, rank: 250 }] } });
    const op = plan.courseOps[0];
    expect(op).toMatchObject({ kind: "insert", universityKey: "GB|example university" });
    expect(op?.kind === "insert" && op.doc.tuition?.verifiedOn).toEqual(new Date("2026-11-01T00:00:00Z"));
  });

  it("re-importing the same file changes nothing; a changed fee is an update, matched by external ID even after a rename", () => {
    const existing = { universities: [existingUni()], courses: [existingCourse()] };
    const same = planImport(parseCatalogue(workbook([uniRow()], [courseRow()]), TODAY), existing, newId);
    expect(same.counts).toEqual({ universities: { new: 0, updated: 0, unchanged: 1, error: 0 }, courses: { new: 0, updated: 0, unchanged: 1, error: 0 } });
    expect(same.universityOps).toEqual([]);
    expect(same.courseOps).toEqual([]);

    const changed = planImport(parseCatalogue(workbook([uniRow({ City: "Bradford" })], [courseRow({ "Course name": "BSc Computing (with Foundation Year)", "Tuition per year (international)": 19000 })]), TODAY), existing, newId);
    expect(changed.counts.universities.updated).toBe(1);
    expect(changed.universityOps[0]).toMatchObject({ kind: "update", id: "uni-1", set: { city: "Bradford" }, placeChanged: true });
    expect(changed.counts.courses).toEqual({ new: 0, updated: 1, unchanged: 0, error: 0 });
    expect(changed.courseOps[0]).toMatchObject({ kind: "update", id: "course-1", set: { name: "BSc Computing (with Foundation Year)", tuition: { amountMinor: 1_900_000 } } });
    expect(changed.rows.find((row) => row.status === "updated" && row.sheet === "Courses")?.changes).toEqual(["name", "fee"]);
  });

  it("without an external ID, courses match on university + name + level, case and spacing ignored, keeping their IDs", () => {
    const existing = { universities: [existingUni()], courses: [existingCourse()] };
    const plan = planImport(parseCatalogue(workbook([], [courseRow({ "Course name": "bsc  computer science WITH foundation year", x_UKPRN: null, x_course_id: null, x_ucas_code: null, "Tuition per year (international)": 20000 })]), TODAY), existing, newId);
    expect(plan.counts.courses).toEqual({ new: 0, updated: 1, unchanged: 0, error: 0 });
    const op = plan.courseOps[0];
    expect(op?.kind === "update" && "externalKey" in op.set).toBe(false);
  });

  it("moves a short Master's that an earlier import filed as Integrated Master's, never adding a second copy (R155)", () => {
    const march = { "Course name": "MArch Architecture", Level: "Master's", "Duration (months)": 24, "Qualification type": "MArch" };
    const noIds = { x_UKPRN: null, x_course_id: null, x_ucas_code: null };
    const saved = { name: "MArch Architecture", level: "integrated_masters" as const, durationMonths: 24, qualificationType: "MArch" };
    const plan = (row: Row, course: Partial<ExistingCourse>) => planImport(parseCatalogue(workbook([uniRow()], [courseRow(row)]), TODAY), { universities: [existingUni()], courses: [existingCourse(course)] }, newId);

    const withId = plan(march, saved);
    expect(withId.counts.courses).toEqual({ new: 0, updated: 1, unchanged: 0, error: 0 });
    expect(withId.courseOps[0]).toEqual({ kind: "update", id: "course-1", universityKey: "GB|example university", set: { level: "masters" } });

    const withoutId = plan({ ...march, ...noIds }, { ...saved, externalIds: undefined, externalKey: null });
    expect(withoutId.counts.courses).toEqual({ new: 0, updated: 1, unchanged: 0, error: 0 });
    expect(withoutId.courseOps[0]).toMatchObject({ kind: "update", id: "course-1", set: { level: "masters" } });

    // A real integrated degree with the same name (longer, or marked as one) is a different course.
    for (const other of [{ durationMonths: 60 }, { features: ["integrated master's (undergraduate)"] }]) {
      expect(plan({ ...march, ...noIds }, { ...saved, externalIds: undefined, externalKey: null, ...other }).counts.courses).toEqual({ new: 1, updated: 0, unchanged: 0, error: 0 });
    }
  });

  it("duplicates in the file and ambiguous matches are row errors, never duplicates", () => {
    const plan = planImport(
      parseCatalogue(
        workbook(
          [uniRow(), uniRow({ "University name": "EXAMPLE university" })],
          [
            courseRow(),
            courseRow({ "Course name": "Another name, same ID" }),
            courseRow({ "Course name": "MSc Data", Level: "masters", x_course_id: null }),
            courseRow({ "Course name": "MSc  data", Level: "masters", x_course_id: null }),
            courseRow({ "University name": "Nowhere University", x_course_id: "Z" }),
          ],
        ),
        TODAY,
      ),
      { universities: [], courses: [] },
      newId,
    );
    expect(plan.counts.universities).toEqual({ new: 1, updated: 0, unchanged: 0, error: 1 });
    expect(plan.counts.courses).toEqual({ new: 2, updated: 0, unchanged: 0, error: 3 });
    expect(plan.issues.map((issue) => issue.message)).toEqual(
      expect.arrayContaining(["Same university and country as row 2.", "Same course ID as row 2.", expect.stringContaining("Same university, course name and level as row 4"), expect.stringContaining('No university "Nowhere University" in GB')]),
    );

    const twoAlready = planImport(
      parseCatalogue(workbook([], [courseRow({ x_course_id: null })]), TODAY),
      { universities: [existingUni()], courses: [existingCourse({ _id: "c1", externalKey: null }), existingCourse({ _id: "c2", externalKey: null })] },
      newId,
    );
    expect(twoAlready.counts.courses.error).toBe(1);
    expect(twoAlready.issues[0]?.message).toMatch(/2 courses already have this name/);
  });

  it("the fee source must be on the university's own website", () => {
    const plan = planImport(parseCatalogue(workbook([uniRow()], [courseRow({ "Fee source URL": "https://fees-aggregator.com/example" })]), TODAY), { universities: [], courses: [] }, newId);
    expect(plan.counts.courses.error).toBe(1);
    expect(plan.issues[0]).toMatchObject({ sheet: "Courses", row: 2, column: "Fee source URL" });
  });
});

// The real UK base file (Discover Uni, 27,030 courses). Not in the repo; kept next to it in catalogue-data/.
const UK_FILE = process.env.CATALOGUE_UK_FILE ?? fileURLToPath(new URL("../../../../catalogue-data/uk/catalogue-GB-undergraduate-base.xlsx", import.meta.url));

describe.skipIf(!existsSync(UK_FILE))("catalogue import: the UK base file", () => {
  it("27,030 courses and 448 universities import cleanly, quickly, with entry routes and the new levels", () => {
    const started = Date.now();
    const parsed = parseCatalogue(readXlsx(new Uint8Array(readFileSync(UK_FILE)), ["Universities", "Courses"]), TODAY);
    expect(parsed.issues).toEqual([]);
    expect(parsed.universities).toHaveLength(448);
    expect(parsed.courses).toHaveLength(27_030);
    const plan = planImport(parsed, { universities: [], courses: [] }, newId);
    expect(plan.issues).toEqual([]);
    expect(plan.counts).toEqual({ universities: { new: 448, updated: 0, unchanged: 0, error: 0 }, courses: { new: 27_030, updated: 0, unchanged: 0, error: 0 } });
    expect(Date.now() - started).toBeLessThan(30_000);

    const byLevel = Object.groupBy(parsed.courses, (course) => course.level);
    expect(byLevel.bachelors?.length).toBe(25_842);
    expect(byLevel.diploma?.length).toBe(1_188);
    const byRoute = Object.groupBy(parsed.courses, (course) => course.entryRoute ?? "none");
    expect(byRoute.direct?.length).toBe(20_281);
    expect(byRoute.includes_foundation?.length).toBe(4_120);
    expect(byRoute.foundation_available?.length).toBe(2_629);
    expect(parsed.courses.every((course) => course.externalKey !== null && course.active === false && course.tuition === null)).toBe(true);
  }, 120_000);
});

describe("catalogue import: fees the collector flagged never reach students", () => {
  const HEADERS = [...COURSE_HEADERS, "x_status", "x_fee_verified"];
  const REVIEW_HEADERS = ["University name", "Course name", "Level", "Course URL", "Issue", "Detail", "x_course_id"];

  function collectorWorkbook(courses: Row[], review: Row[] | null = null) {
    const sheets = [
      { name: "Universities", header: true, rows: [UNI_HEADERS, ...[uniRow()].map((row) => UNI_HEADERS.map((header) => row[header] ?? null))] },
      { name: "Courses", header: true, rows: [HEADERS, ...courses.map((row) => HEADERS.map((header) => row[header] ?? null))] },
    ];
    if (review) sheets.push({ name: "NeedsReview", header: true, rows: [REVIEW_HEADERS, ...review.map((row) => REVIEW_HEADERS.map((header) => row[header] ?? null))] });
    return readXlsx(writeXlsx(sheets));
  }
  const row = (id: string, extra: Row = {}): Row => courseRow({ "Course name": `Course ${id}`, x_course_id: id, "Course URL": `https://www.example.ac.uk/${id}`, x_status: "ok", x_fee_verified: "yes", ...extra });

  it("a verified fee with status ok is kept; earlier-year, year-not-stated and unverified fees import as no fee with an internal reason", () => {
    const parsed = parseCatalogue(
      collectorWorkbook([
        row("OK"),
        row("EARLIER", { x_status: "needs review: fee for an earlier year", x_fee_verified: "no", "Academic year": "2025/26" }),
        // Year not stated: the fee columns would fail validation (no academic year) if they weren't dropped.
        row("NOYEAR", { x_status: "needs review: fee year not stated", x_fee_verified: "no", "Academic year": null }),
        row("UNVERIFIED", { x_fee_verified: "no" }),
      ]),
      TODAY,
    );
    expect(parsed.issues).toEqual([]);
    const byId = new Map(parsed.courses.map((course) => [course.externalIds.courseId, course]));
    expect(byId.get("OK")).toMatchObject({ tuition: { amountMinor: 1_850_000 }, feeReviewNote: null });
    for (const id of ["EARLIER", "NOYEAR", "UNVERIFIED"]) expect(byId.get(id)?.tuition, id).toBeNull();
    expect(byId.get("EARLIER")?.feeReviewNote).toMatch(/fee for an earlier year.*18500 GBP for 2025\/26/);
    expect(byId.get("NOYEAR")?.feeReviewNote).toMatch(/fee year not stated.*for a year not stated/);
    expect(byId.get("UNVERIFIED")?.feeReviewNote).toMatch(/not marked verified/);
    expect(parsed.notices.join(" ")).toMatch(/3 fees are held back from students/);
  });

  it("a row listed in the NeedsReview sheet loses its fee even when its own status says ok, matched by course ID or by name and page", () => {
    const parsed = parseCatalogue(
      collectorWorkbook(
        [row("BYID"), row("BYNAME"), row("CLEAN")],
        [
          { "University name": "Example University", "Course name": "Something else", Issue: "fee for an earlier year", x_course_id: "BYID" },
          { "University name": "Example University", "Course name": "Course BYNAME", "Course URL": "https://www.example.ac.uk/BYNAME", Issue: "low-confidence extraction" },
        ],
      ),
      TODAY,
    );
    const byId = new Map(parsed.courses.map((course) => [course.externalIds.courseId, course]));
    expect(byId.get("BYID")).toMatchObject({ tuition: null, feeReviewNote: expect.stringMatching(/NeedsReview \(fee for an earlier year\)/) });
    expect(byId.get("BYNAME")).toMatchObject({ tuition: null, feeReviewNote: expect.stringMatching(/low-confidence extraction/) });
    expect(byId.get("CLEAN")).toMatchObject({ tuition: { amountMinor: 1_850_000 }, feeReviewNote: null });
  });

  it("a template file without collector columns keeps its fees, and a NeedsReview sheet without its columns stops the import", () => {
    expect(parseCatalogue(workbook([uniRow()], [courseRow()]), TODAY).courses[0]).toMatchObject({ tuition: { amountMinor: 1_850_000 }, feeReviewNote: null });
    const broken = readXlsx(
      writeXlsx([
        { name: "Universities", header: true, rows: [UNI_HEADERS, UNI_HEADERS.map((header) => uniRow()[header] ?? null)] },
        { name: "Courses", header: true, rows: [COURSE_HEADERS, COURSE_HEADERS.map((header) => courseRow()[header] ?? null)] },
        { name: "NeedsReview", header: true, rows: [["Something"], ["x"]] },
      ]),
    );
    const parsed = parseCatalogue(broken, TODAY);
    expect(parsed.courses).toEqual([]);
    expect(parsed.issues.some((issue) => issue.sheet === "NeedsReview" && /Issue/.test(issue.message))).toBe(true);
  });

  it("the plan records the note, and a re-import that clears the flag restores the fee", () => {
    const flagged = parseCatalogue(collectorWorkbook([row("X", { x_status: "needs review: fee year not stated", "Academic year": null })]), TODAY);
    const first = planImport(flagged, { universities: [], courses: [] }, newId);
    expect(first.courseOps[0]).toMatchObject({ kind: "insert", doc: { tuition: null, feeReviewNote: expect.stringMatching(/fee year not stated/) } });
    const doc = first.courseOps[0]!.kind === "insert" ? first.courseOps[0]!.doc : null;
    const existingUni: ExistingUniversity = { _id: "u1", ...(first.universityOps[0]!.kind === "insert" ? first.universityOps[0]!.doc : ({} as never)) };
    const existing: ExistingCourse = { _id: "c1", universityId: "u1", ...doc! };
    const fixed = planImport(parseCatalogue(collectorWorkbook([row("X")]), TODAY), { universities: [existingUni], courses: [existing] }, newId);
    expect(fixed.courseOps[0]).toMatchObject({ kind: "update", set: { tuition: { amountMinor: 1_850_000 }, feeReviewNote: null } });
    expect(fixed.rows.find((result) => result.sheet === "Courses")?.changes).toEqual(expect.arrayContaining(["fee", "fee review note"]));
  });
});
