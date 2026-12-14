import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { COURSE_COLUMNS, COURSE_EXAMPLE, UNIVERSITY_COLUMNS, UNIVERSITY_EXAMPLE } from "@/features/university-finder/constants/catalogue-import.constants";
import {
  type ApplyProgress,
  applyCatalogueImportDefinition,
  type CataloguePreview,
  catalogueImportReportDefinition,
  catalogueTemplateDefinition,
  previewCatalogueImportDefinition,
} from "@/features/university-finder/server/catalogue-import";
import { CatalogueImportModel } from "@/features/university-finder/server/catalogue-import.model";
import {
  addFavouriteDefinition,
  exportShortlistDefinition,
  listFavourites,
  saveShortlistItemDefinition,
  searchDefinition,
  staleFeeReport,
  studentShortlist,
} from "@/features/university-finder/server/universities";
import { CourseModel, UniversityModel } from "@/features/university-finder/server/university.model";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import type { SessionUser } from "@/lib/auth/session";
import { type CellValue, readXlsx, writeXlsx } from "@/lib/files/xlsx";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-14T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
let admin: SessionUser;

const UNI_HEADERS = UNIVERSITY_COLUMNS.map((column) => column.header);
const COURSE_HEADERS = COURSE_COLUMNS.map((column) => column.header);
type Row = Record<string, CellValue>;

function file(universities: Row[], courses: Row[]): Uint8Array {
  return writeXlsx([
    { name: "Universities", header: true, rows: [UNI_HEADERS, ...universities.map((row) => UNI_HEADERS.map((header) => row[header] ?? null))] },
    { name: "Courses", header: true, rows: [COURSE_HEADERS, ...courses.map((row) => COURSE_HEADERS.map((header) => row[header] ?? null))] },
  ]);
}

const SECRET_UNI = { "Internal notes": "SECRET-UNI-NOTE", "Pathway provider": "SECRET-PATHWAY", "Commission %": 15, Partner: true, Active: true };
const uni = (extra: Row = {}): Row => ({ ...UNIVERSITY_EXAMPLE, ...SECRET_UNI, ...extra });
const course = (extra: Row = {}): Row => ({ ...COURSE_EXAMPLE, "Internal notes": "SECRET-COURSE-NOTE", Active: true, ...extra });

async function preview(bytes: Uint8Array, user: SessionUser = admin): Promise<CataloguePreview> {
  return expectOk(await runAs(previewCatalogueImportDefinition, { fileName: "catalogue.xlsx", body: bytes }, user, deps));
}

async function applyAll(importId: string, user: SessionUser = admin): Promise<ApplyProgress> {
  for (let call = 0; call < 500; call += 1) {
    const progress = expectOk(await runAs(applyCatalogueImportDefinition, { importId }, user, deps));
    if (progress.status === "applied") return progress;
  }
  throw new Error("import never finished");
}

async function importFile(bytes: Uint8Array): Promise<{ preview: CataloguePreview; progress: ApplyProgress }> {
  const result = await preview(bytes);
  return { preview: result, progress: await applyAll(result.importId) };
}

const search = (extra: Record<string, unknown> = {}) => ({ countries: ["GB"], level: "bachelors", ...extra });

describe("Catalogue import (Admin → Universities → Import catalogue)", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2026-12-14T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
    admin = await makeUser("admin");
  });

  it("only Admin and Super Admin can preview, apply, download the report or the template", async () => {
    const bytes = file([uni()], [course()]);
    for (const role of ["student", "parent", "mentor", "partner", "content_editor"] as const) {
      const user = await makeUser(role);
      expect(await runAs(previewCatalogueImportDefinition, { body: bytes }, user, deps)).toMatchObject({ ok: false, status: 403 });
      expect(await runAs(catalogueTemplateDefinition, {}, user, deps)).toMatchObject({ ok: false, status: 403 });
      expect(await runAs(applyCatalogueImportDefinition, { importId: crypto.randomUUID() }, user, deps)).toMatchObject({ ok: false, status: 403 });
      expect(await runAs(catalogueImportReportDefinition, { importId: crypto.randomUUID() }, user, deps)).toMatchObject({ ok: false, status: 403 });
    }
    expect(await runAs(previewCatalogueImportDefinition, { body: bytes }, null, deps)).toMatchObject({ ok: false, status: 401 });
    const superAdmin = await makeUser("super_admin");
    const fromSuper = await preview(bytes, superAdmin);
    // Someone else's preview can't be applied or read.
    expect(await runAs(applyCatalogueImportDefinition, { importId: fromSuper.importId }, admin, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await runAs(catalogueImportReportDefinition, { importId: fromSuper.importId }, admin, deps)).toMatchObject({ ok: false, status: 404 });
    expect((await applyAll(fromSuper.importId, superAdmin)).status).toBe("applied");
  });

  it("the template has the exact headers and one example row, and imports cleanly", async () => {
    const template = expectOk(await runAs(catalogueTemplateDefinition, {}, admin, deps));
    const sheets = readXlsx(template.body as Uint8Array);
    expect(sheets.get("Universities")?.[0]?.cells).toEqual(UNI_HEADERS);
    expect(sheets.get("Courses")?.[0]?.cells).toEqual(COURSE_HEADERS);
    expect(sheets.get("Universities")).toHaveLength(2);
    expect(sheets.get("Courses")).toHaveLength(2);
    const result = await preview(template.body as Uint8Array);
    expect(result.issueCount).toBe(0);
    expect(result.counts).toEqual({ universities: { new: 1, updated: 0, unchanged: 0, error: 0 }, courses: { new: 1, updated: 0, unchanged: 0, error: 0 } });
  });

  it("valid import: preview changes nothing; confirm writes in chunks and audits who, when and counts", async () => {
    const courses = Array.from({ length: 1_203 }, (_, index) => course({ "Course name": `BSc Course ${index}`, x_course_id: `C-${index}` }));
    const result = await preview(file([uni()], courses));
    expect(result.counts.courses.new).toBe(1_203);
    expect(await CourseModel.countDocuments()).toBe(0);
    expect(await UniversityModel.countDocuments()).toBe(0);

    const progress = await applyAll(result.importId);
    expect(progress).toMatchObject({ status: "applied", chunksTotal: 4, chunksDone: 4, failedWrites: 0 });
    expect(await UniversityModel.countDocuments()).toBe(1);
    expect(await CourseModel.countDocuments()).toBe(1_203);
    const stored = await CourseModel.findOne({ externalKey: "ukprn:10000000|C-7" }).lean();
    expect(stored).toMatchObject({ universityName: "Example University", country: "GB", city: "Leeds", level: "bachelors", entryRoute: "includes_foundation", campus: "City Campus", qualificationType: "BSc", externalIds: { ukprn: "10000000", courseId: "C-7", ucasCode: "G401" }, tuition: { amountMinor: 1_850_000, currency: "GBP" } });

    const audits = await AuditEntryModel.find({ targetId: result.importId }).sort({ createdAt: 1 }).lean();
    expect(audits.map((entry) => entry.action)).toEqual(["universities.catalogue_import_started", "universities.catalogue_imported"]);
    expect(audits[1]).toMatchObject({ actor: { type: "user", id: admin.id, role: "admin" }, after: { fileName: "catalogue.xlsx", counts: { courses: { new: 1_203 } } } });
    // Applying again is a no-op.
    expect((await applyAll(result.importId)).status).toBe("applied");
    expect(await AuditEntryModel.countDocuments({ action: "universities.catalogue_imported" })).toBe(1);
  });

  it("re-import: same file unchanged, edits update in place, never duplicating", async () => {
    const rows = [course(), course({ "Course name": "HND Computing", Level: "HND", x_course_id: "HND-1", "Entry route": "Direct entry" }), course({ "Course name": "MSc Data", Level: "masters", x_course_id: null, x_UKPRN: null })];
    await importFile(file([uni()], rows));
    expect(await CourseModel.countDocuments()).toBe(3);

    const again = await preview(file([uni()], rows));
    expect(again.counts).toEqual({ universities: { new: 0, updated: 0, unchanged: 1, error: 0 }, courses: { new: 0, updated: 0, unchanged: 3, error: 0 } });
    expect(again.canApply).toBe(false);

    const edited = [course({ "Tuition per year (international)": 19_500 }), rows[1]!, course({ "Course name": "MSc  DATA", Level: "masters", x_course_id: null, x_UKPRN: null, "IELTS overall": 7 })];
    const { preview: changed } = await importFile(file([uni({ City: "Bradford" })], edited));
    expect(changed.counts).toEqual({ universities: { new: 0, updated: 1, unchanged: 0, error: 0 }, courses: { new: 0, updated: 2, unchanged: 1, error: 0 } });
    expect(await CourseModel.countDocuments()).toBe(3);
    expect(await UniversityModel.countDocuments()).toBe(1);
    expect((await CourseModel.findOne({ externalKey: "ukprn:10000000|EX-CS-FY" }).lean())?.tuition?.amountMinor).toBe(1_950_000);
    expect((await CourseModel.findOne({ name: "MSc  DATA" }).lean())?.english?.ielts).toBe(7);
    // The university's new city reaches every course's copy.
    expect(await CourseModel.countDocuments({ city: "Bradford" })).toBe(3);
  });

  it("row errors are reported (and downloadable) while good rows still import", async () => {
    const result = await preview(
      file(
        [uni(), uni({ "University name": "Broken Uni", Country: "ZZ" })],
        [course(), course({ "Course name": "MSc Bad Fee", Level: "masters", x_course_id: "BAD", "Fee source URL": "https://aggregator.example.com/fees" }), course({ "Course name": "x", x_course_id: "SHORT" }), course({ "University name": "Broken Uni", x_course_id: "ORPHAN" })],
      ),
    );
    expect(result.counts.universities).toEqual({ new: 1, updated: 0, unchanged: 0, error: 1 });
    expect(result.counts.courses).toEqual({ new: 1, updated: 0, unchanged: 0, error: 3 });
    expect(result.issues.map((issue) => `${issue.sheet} ${issue.row} ${issue.column}`)).toEqual(expect.arrayContaining(["Universities 3 Country", "Courses 3 Fee source URL", "Courses 4 Course name", "Courses 5 University name"]));

    const report = expectOk(await runAs(catalogueImportReportDefinition, { importId: result.importId }, admin, deps));
    expect(report.filename).toBe("catalogue-errors.csv");
    const csv = report.body as string;
    expect(csv.split("\r\n")).toHaveLength(1 + result.issueCount);
    expect(csv).toContain('"Courses","3","Example University: MSc Bad Fee","Fee source URL"');

    await applyAll(result.importId);
    expect(await CourseModel.countDocuments()).toBe(1);
  });

  it("one import applies at a time; an expired preview must be uploaded again", async () => {
    const first = await preview(file([uni()], Array.from({ length: 600 }, (_, index) => course({ "Course name": `Course ${index}`, x_course_id: `A-${index}` }))));
    const second = await preview(file([uni({ "University name": "Second University" })], []));
    // Start the first one by hand (lock taken), then try the second.
    await CatalogueImportModel.updateOne({ _id: first.importId }, { $set: { status: "applying", applyLock: "catalogue", startedAt: time.clock.now(), lastProgressAt: time.clock.now() } });
    expect(await runAs(applyCatalogueImportDefinition, { importId: second.importId }, admin, deps)).toMatchObject({ ok: false, status: 409 });
    // Half an hour without progress: the stuck import stops blocking others.
    time.set("2026-12-14T09:45:00Z");
    expect((await applyAll(second.importId)).status).toBe("applied");
    time.set("2026-12-16T09:00:00Z");
    const late = await preview(file([uni({ "University name": "Late University" })], []));
    time.set("2026-12-17T10:00:00Z");
    expect(await runAs(applyCatalogueImportDefinition, { importId: late.importId }, admin, deps)).toMatchObject({ ok: false, status: 422 });
  });

  it("students: new levels and the entry-route filter work; inactive and internal data never show; a missing fee says check current fee", async () => {
    await importFile(
      file(
        [uni(), uni({ "University name": "Hidden University", Active: false })],
        [
          course({ "Course name": "BSc with Foundation Year", x_course_id: "FY" }),
          course({ "Course name": "BSc Direct", "Entry route": "Direct entry", x_course_id: "DIRECT", "Tuition per year (international)": null, Currency: null, "Academic year": null, "Fee source URL": null, "Fee checked on": null }),
          course({ "Course name": "BSc Foundation Available", "Entry route": "Degree with foundation year available", x_course_id: "AVAILABLE" }),
          course({ "Course name": "International Foundation Year", Level: "foundation", "Entry route": null, x_course_id: "IFY" }),
          course({ "Course name": "HND Business", Level: "HND", Subject: "business", "Entry route": "Direct entry", x_course_id: "HND" }),
          course({ "Course name": "BSc Inactive", Active: false, x_course_id: "OFF" }),
          course({ "University name": "Hidden University", "Course name": "BSc At Hidden Uni", x_course_id: "HIDDEN", "Fee source URL": null, "Tuition per year (international)": null }),
        ],
      ),
    );
    const student = await makeUser("student");
    const names = async (input: Record<string, unknown>) => expectOk(await runAs(searchDefinition, search(input), student, deps)).results.map((result) => result.courseName).sort();

    expect(await names({})).toEqual(["BSc Direct", "BSc Foundation Available", "BSc with Foundation Year"]);
    expect(await names({ entryRoutes: ["includes_foundation", "foundation_available"] })).toEqual(["BSc Foundation Available", "BSc with Foundation Year"]);
    expect(await names({ entryRoutes: ["direct"] })).toEqual(["BSc Direct"]);
    expect(await names({ level: "foundation" })).toEqual(["International Foundation Year"]);
    expect(await names({ level: "diploma" })).toEqual(["HND Business"]);
    expect(await runAs(searchDefinition, search({ entryRoutes: ["sideways"] }), student, deps)).toMatchObject({ ok: false, status: 400 });

    const raw = expectOk(await runAs(searchDefinition, search({ budget: { minMinor: 0, maxMinor: 100_000_000_00, currency: "PKR" } }), student, deps));
    const direct = raw.results.find((result) => result.courseName === "BSc Direct");
    expect(direct).toMatchObject({ tuition: null, checkCurrentFee: true, entryRoute: "direct" });
    const json = JSON.stringify(raw);
    for (const secret of ["SECRET-UNI-NOTE", "SECRET-PATHWAY", "SECRET-COURSE-NOTE", "commission", "partner", "sourceUrl", "verifiedOn", "externalIds", "x_course_id", "ukprn", "fees"]) expect(json).not.toContain(secret);

    // Favourites and shortlists drop a course once it's made inactive.
    const fy = await CourseModel.findOne({ name: "BSc with Foundation Year" }).lean();
    expectOk(await runAs(addFavouriteDefinition, { courseId: fy!._id }, student, deps));
    expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId: fy!._id, comment: "Good fit" }, admin, deps));
    expect(await listFavourites(student.id, time.clock.now())).toHaveLength(1);
    await importFile(file([uni()], [course({ "Course name": "BSc with Foundation Year", x_course_id: "FY", Active: false })]));
    expect(await listFavourites(student.id, time.clock.now())).toHaveLength(0);
    expect(await studentShortlist(student.id, time.clock.now())).toHaveLength(0);
    const exported = expectOk(await runAs(exportShortlistDefinition, { format: "csv" }, student, deps));
    expect(String(exported.body)).not.toContain("BSc with Foundation Year");
    expect(await names({})).toEqual(["BSc Direct", "BSc Foundation Available"]);
  });

  it("the 12-month stale-fee report still works for imported fees", async () => {
    await importFile(file([uni()], [course({ "Fee checked on": "2025-11-01", x_course_id: "OLD" }), course({ "Course name": "BSc New", x_course_id: "NEW" }), course({ "Course name": "BSc No Fee", x_course_id: "NOFEE", "Tuition per year (international)": null })]));
    const stale = await staleFeeReport(time.clock.now());
    expect(stale.map((row) => row.courseName)).toEqual(["BSc Computer Science with Foundation Year"]);
    const student = await makeUser("student");
    const results = expectOk(await runAs(searchDefinition, search(), student, deps)).results;
    expect(Object.fromEntries(results.map((result) => [result.courseName, result.checkCurrentFee]))).toEqual({ "BSc Computer Science with Foundation Year": true, "BSc New": false, "BSc No Fee": true });
  });
});

// The real UK base file (Discover Uni, 27,030 courses), kept next to the repo in catalogue-data/.
const UK_FILE = process.env.CATALOGUE_UK_FILE ?? fileURLToPath(new URL("../../../catalogue-data/uk/catalogue-GB-undergraduate-base.xlsx", import.meta.url));

describe.skipIf(!existsSync(UK_FILE))("Catalogue import: the UK base file end to end", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
    admin = await makeUser("admin");
  });
  afterAll(async () => stop());

  it("imports 448 universities and 27,030 courses cleanly; re-importing changes nothing", async () => {
    const bytes = new Uint8Array(readFileSync(UK_FILE));
    const { preview: first, progress } = await importFile(bytes);
    expect(first.issueCount).toBe(0);
    expect(first.counts).toEqual({ universities: { new: 448, updated: 0, unchanged: 0, error: 0 }, courses: { new: 27_030, updated: 0, unchanged: 0, error: 0 } });
    expect(progress).toMatchObject({ status: "applied", failedWrites: 0 });
    expect(await UniversityModel.countDocuments()).toBe(448);
    expect(await CourseModel.countDocuments()).toBe(27_030);
    expect(await CourseModel.countDocuments({ level: "diploma" })).toBe(1_188);
    expect(await CourseModel.countDocuments({ entryRoute: "includes_foundation" })).toBe(4_120);
    // Every course is Active = FALSE in the base file: none reach students yet.
    const student = await makeUser("student");
    expect(expectOk(await runAs(searchDefinition, search(), student, deps)).results).toEqual([]);

    const again = await preview(bytes);
    expect(again.counts).toEqual({ universities: { new: 0, updated: 0, unchanged: 448, error: 0 }, courses: { new: 0, updated: 0, unchanged: 27_030, error: 0 } });
    expect(await CourseModel.countDocuments()).toBe(27_030);
  }, 600_000);
});
