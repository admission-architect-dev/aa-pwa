import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { COURSE_COLUMNS, COURSE_EXAMPLE, UNIVERSITY_COLUMNS, UNIVERSITY_EXAMPLE } from "@/features/university-finder/constants/catalogue-import.constants";
import { IMPORT_PART_BYTES } from "@/features/university-finder/constants/catalogue-import.constants";
import {
  type ApplyProgress,
  applyCatalogueImportDefinition,
  type CataloguePreview,
  catalogueImportReportDefinition,
  catalogueImportTuning,
  catalogueTemplateDefinition,
  type PrepareProgress,
  prepareCataloguePreviewDefinition,
  startCatalogueUploadDefinition,
  uploadCataloguePartDefinition,
} from "@/features/university-finder/server/catalogue-import";
import { CatalogueImportModel, ImportChunkModel, ImportPartModel } from "@/features/university-finder/server/catalogue-import.model";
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

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** What the browser does: announce the file, then send it in parts of at most 3 MB. */
async function startUpload(bytes: Uint8Array, user: SessionUser = admin): Promise<{ importId: string; partBytes: number; partsTotal: number }> {
  return expectOk(await runAs(startCatalogueUploadDefinition, { fileName: "catalogue.xlsx", size: bytes.length, sha256: sha256(bytes) }, user, deps));
}

const partOf = (bytes: Uint8Array, index: number) => bytes.subarray(index * IMPORT_PART_BYTES, (index + 1) * IMPORT_PART_BYTES);
// The parts route passes the query string through, so the index arrives as text.
const sendPart = (importId: string, index: number, body: Uint8Array, user: SessionUser = admin) => runAs(uploadCataloguePartDefinition, { importId, index: String(index), body }, user, deps);

async function upload(bytes: Uint8Array, user: SessionUser = admin): Promise<string> {
  const started = await startUpload(bytes, user);
  for (let index = 0; index < started.partsTotal; index += 1) expectOk(await sendPart(started.importId, index, partOf(bytes, index), user));
  return started.importId;
}

const prepareStep = (importId: string, user: SessionUser = admin) => runAs(prepareCataloguePreviewDefinition, { importId }, user, deps);

/** Calls the preview step until the preview is ready, as the page does; returns it and how many calls it took. */
async function prepare(importId: string, user: SessionUser = admin): Promise<{ preview: CataloguePreview; steps: PrepareProgress[] }> {
  const steps: PrepareProgress[] = [];
  for (let call = 0; call < 10_000; call += 1) {
    const step = expectOk(await prepareStep(importId, user));
    steps.push(step);
    if (step.preview) return { preview: step.preview, steps };
  }
  throw new Error("preview never finished");
}

async function preview(bytes: Uint8Array, user: SessionUser = admin): Promise<CataloguePreview> {
  return (await prepare(await upload(bytes, user), user)).preview;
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
    catalogueImportTuning.stepBudgetMs = 8_000;
    catalogueImportTuning.cachePlans = true;
  });

  it("only Admin and Super Admin can preview, apply, download the report or the template", async () => {
    const bytes = file([uni()], [course()]);
    const mine = await startUpload(bytes);
    for (const role of ["student", "parent", "mentor", "partner", "content_editor"] as const) {
      const user = await makeUser(role);
      expect(await runAs(startCatalogueUploadDefinition, { size: bytes.length, sha256: sha256(bytes) }, user, deps)).toMatchObject({ ok: false, status: 403 });
      expect(await sendPart(mine.importId, 0, bytes, user)).toMatchObject({ ok: false, status: 403 });
      expect(await prepareStep(mine.importId, user)).toMatchObject({ ok: false, status: 403 });
      expect(await runAs(catalogueTemplateDefinition, {}, user, deps)).toMatchObject({ ok: false, status: 403 });
      expect(await runAs(applyCatalogueImportDefinition, { importId: crypto.randomUUID() }, user, deps)).toMatchObject({ ok: false, status: 403 });
      expect(await runAs(catalogueImportReportDefinition, { importId: crypto.randomUUID() }, user, deps)).toMatchObject({ ok: false, status: 403 });
    }
    expect(await runAs(startCatalogueUploadDefinition, { size: bytes.length, sha256: sha256(bytes) }, null, deps)).toMatchObject({ ok: false, status: 401 });
    const superAdmin = await makeUser("super_admin");
    // Someone else's upload can't be added to or continued.
    expect(await sendPart(mine.importId, 0, bytes, superAdmin)).toMatchObject({ ok: false, status: 404 });
    expect(await prepareStep(mine.importId, superAdmin)).toMatchObject({ ok: false, status: 404 });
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
    expect(stored).toMatchObject({ universityName: "Example University", country: "GB", city: "Leeds", level: "bachelors", entryRoute: "includes_foundation", campus: "City Campus", qualificationType: "BSc", externalIds: { ukprn: "10000000", courseId: "C-7", ucasCode: "G401" }, tuition: { amountMinor: 1_850_000, currency: "GBP" }, feeReviewNote: null });
    // Search copies: the university's active flag and best rank ride on every course.
    expect(stored).toMatchObject({ universityActive: true, bestRank: 250 });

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

  describe("R140: upload in parts, preview in steps", () => {
    const noteFor = (index: number) => createHash("sha256").update(`note-${index}`).digest("hex").repeat(25).slice(0, 1_500);
    const bigCourses = (count: number) => Array.from({ length: count }, (_, index) => course({ "Course name": `BSc Course ${index}`, x_course_id: `BIG-${index}`, "Internal notes": noteFor(index) }));

    it("a file over 4.5 MB goes up in 3 MB parts, is reassembled and imports", async () => {
      const bytes = file([uni()], bigCourses(2_500));
      expect(bytes.length).toBeGreaterThan(4_500_000);
      const started = await startUpload(bytes);
      expect(started.partBytes).toBeLessThanOrEqual(3_000_000);
      expect(started.partsTotal).toBe(Math.ceil(bytes.length / IMPORT_PART_BYTES));
      expect(started.partsTotal).toBeGreaterThan(1);
      // Parts may arrive in any order, and one sent twice replaces itself.
      for (let index = started.partsTotal - 1; index >= 0; index -= 1) expectOk(await sendPart(started.importId, index, partOf(bytes, index)));
      expect(expectOk(await sendPart(started.importId, 0, partOf(bytes, 0)))).toEqual({ received: started.partsTotal, partsTotal: started.partsTotal });
      expect(await ImportPartModel.countDocuments({ importId: started.importId })).toBe(started.partsTotal);

      const { preview: result } = await prepare(started.importId);
      expect(result.counts.courses).toEqual({ new: 2_500, updated: 0, unchanged: 0, error: 0 });
      const record = await CatalogueImportModel.findById(started.importId).lean();
      expect(record).toMatchObject({ status: "ready", verified: true, fileSize: bytes.length, fileHash: sha256(bytes) });
      // The chunks and parts expire a week after the upload (TTL).
      const part = await ImportPartModel.findOne({ importId: started.importId }).lean();
      expect(part!.expiresAt.toISOString()).toBe("2026-12-21T09:00:00.000Z");

      expect((await applyAll(result.importId)).status).toBe("applied");
      expect(await CourseModel.countDocuments()).toBe(2_500);
      expect((await CourseModel.findOne({ externalKey: "ukprn:10000000|BIG-42" }).lean())?.internalNotes).toBe(noteFor(42));
      const audit = await AuditEntryModel.findOne({ action: "universities.catalogue_imported", targetId: started.importId }).lean();
      expect(audit?.after).toMatchObject({ fileHash: sha256(bytes) });
    }, 120_000);

    it("refuses a part of the wrong size, a missing part, and a tampered part", async () => {
      const bytes = file([uni()], bigCourses(2_500));
      const started = await startUpload(bytes);
      const last = started.partsTotal - 1;
      // Wrong size, or a part that doesn't exist.
      expect(await sendPart(started.importId, 0, partOf(bytes, 0).subarray(1))).toMatchObject({ ok: false, status: 400 });
      expect(await sendPart(started.importId, started.partsTotal, partOf(bytes, 0))).toMatchObject({ ok: false, status: 400 });
      // Missing: everything but the last part.
      for (let index = 0; index < last; index += 1) expectOk(await sendPart(started.importId, index, partOf(bytes, index)));
      const missing = await prepareStep(started.importId);
      expect(missing).toMatchObject({ ok: false, status: 400 });
      expect(missing.ok ? "" : missing.message).toContain(`Part ${last + 1} of ${started.partsTotal} hasn't arrived`);
      expect((await CatalogueImportModel.findById(started.importId).lean())?.status).toBe("uploading");
      // Sending it lets the preview carry on.
      expectOk(await sendPart(started.importId, last, partOf(bytes, last)));
      expect((await prepare(started.importId)).preview.counts.courses.new).toBe(2_500);

      // Tampered: the right size, different bytes.
      const other = await startUpload(bytes);
      for (let index = 0; index < other.partsTotal; index += 1) {
        const part = new Uint8Array(partOf(bytes, index));
        if (index === 1) part[100] = part[100]! ^ 0xff;
        expectOk(await sendPart(other.importId, index, part));
      }
      const tampered = await prepareStep(other.importId);
      expect(tampered).toMatchObject({ ok: false, status: 400 });
      expect(tampered.ok ? "" : tampered.message).toContain("didn't arrive intact");
      expect((await CatalogueImportModel.findById(other.importId).lean())?.status).toBe("failed");
      expect(await ImportPartModel.countDocuments({ importId: other.importId })).toBe(0);
      expect(await prepareStep(other.importId)).toMatchObject({ ok: false, status: 422 });
      expect(await sendPart(other.importId, 0, partOf(bytes, 0))).toMatchObject({ ok: false, status: 409 });
      expect(await applyAll(other.importId).catch((error: Error) => error.message)).toContain("stopped");
    }, 120_000);

    it("a preview built over many short steps gives the same result as one long step", async () => {
      const rows = [
        ...Array.from({ length: 1_203 }, (_, index) => course({ "Course name": `BSc Course ${index}`, x_course_id: `C-${index}` })),
        course({ "Course name": "x", x_course_id: "BAD" }),
        course({ "Course name": "BSc Course 7", x_course_id: "C-7" }),
      ];
      const bytes = file([uni(), uni({ "University name": "Second University" })], rows);
      const { preview: whole, steps: wholeSteps } = await prepare(await upload(bytes));
      expect(wholeSteps).toHaveLength(1);

      catalogueImportTuning.stepBudgetMs = 0;
      catalogueImportTuning.cachePlans = false;
      const steppedId = await upload(bytes);
      const { preview: stepped, steps } = await prepare(steppedId);
      // One chunk per step: 1 university chunk, 3 course chunks and 1 report chunk.
      expect(steps.length).toBe(5);
      expect(steps.slice(0, -1).map((step) => [step.status, step.done, step.total])).toEqual([
        ["preparing", 1, 5],
        ["preparing", 2, 5],
        ["preparing", 3, 5],
        ["preparing", 4, 5],
      ]);
      // Same preview, apart from the import's own ID and expiry.
      const comparable = (value: CataloguePreview) => ({ ...value, importId: "…", expiresAt: "…" });
      expect(comparable(stepped)).toEqual(comparable(whole));
      expect(stepped.issueCount).toBe(2);
      // Same planned writes, chunk by chunk (new IDs are derived from each import, so compare the rest).
      const planned = async (importId: string) =>
        (await ImportChunkModel.find({ importId }).sort({ kind: 1, seq: 1 }).lean()).map((item) => ({ kind: item.kind, seq: item.seq, items: JSON.parse(JSON.stringify(item.items).replace(/"id":"[^"]+"/g, '"id":"…"')) }));
      expect(await planned(steppedId)).toEqual(await planned(whole.importId));

      // Applying the stepped preview gives the same catalogue as before R140.
      expect((await applyAll(steppedId)).status).toBe("applied");
      expect(await CourseModel.countDocuments()).toBe(1_203);
      expect(await UniversityModel.countDocuments()).toBe(2);
    }, 120_000);

    it("the catalogue changing between steps restarts the preview, so it never mixes two plans", async () => {
      catalogueImportTuning.stepBudgetMs = 0;
      catalogueImportTuning.cachePlans = false;
      const rows = Array.from({ length: 1_100 }, (_, index) => course({ "Course name": `BSc Course ${index}`, x_course_id: `R-${index}` }));
      const importId = await upload(file([uni()], rows));
      expect(expectOk(await prepareStep(importId))).toMatchObject({ status: "preparing", done: 1 });
      // Someone imports the university meanwhile: the plan now updates it instead of adding it.
      await importFile(file([uni({ City: "York" })], []));
      catalogueImportTuning.stepBudgetMs = 0;
      catalogueImportTuning.cachePlans = false;
      const { preview: result } = await prepare(importId);
      expect(result.counts.universities).toEqual({ new: 0, updated: 1, unchanged: 0, error: 0 });
      expect(await ImportChunkModel.countDocuments({ importId, kind: "universities" })).toBe(1);
      await applyAll(importId);
      expect(await UniversityModel.countDocuments()).toBe(1);
      expect(await CourseModel.countDocuments({ city: "Leeds" })).toBe(1_100);
    }, 120_000);

    it("runs one preview step at a time, takes over a stale step lock, and can't be confirmed early", async () => {
      catalogueImportTuning.stepBudgetMs = 0;
      catalogueImportTuning.cachePlans = false;
      const importId = await upload(file([uni()], Array.from({ length: 1_100 }, (_, index) => course({ "Course name": `BSc Course ${index}`, x_course_id: `L-${index}` }))));
      expectOk(await prepareStep(importId));
      expect(await runAs(applyCatalogueImportDefinition, { importId }, admin, deps)).toMatchObject({ ok: false, status: 409 });
      expect(await runAs(catalogueImportReportDefinition, { importId }, admin, deps)).toMatchObject({ ok: false, status: 409 });

      // A step is running (e.g. a double-click): the second call waits instead of working.
      await CatalogueImportModel.updateOne({ _id: importId }, { $set: { stepLockAt: time.clock.now() } });
      expect(expectOk(await prepareStep(importId))).toMatchObject({ busy: true, done: 1, preview: null });
      // The request holding the lock died: after a few minutes the next call takes over.
      time.advanceMinutes(3);
      expect(expectOk(await prepareStep(importId))).toMatchObject({ busy: false, done: 2 });
      expect((await CatalogueImportModel.findById(importId).lean())?.stepLockAt).toBeNull();
      // Progress is stamped with the app clock.
      expect((await CatalogueImportModel.findById(importId).lean())?.lastProgressAt?.toISOString()).toBe("2026-12-14T09:03:00.000Z");
      await prepare(importId);
      time.advanceMinutes(1);
      await applyAll(importId);
      expect((await CatalogueImportModel.findById(importId).lean())?.lastProgressAt?.toISOString()).toBe("2026-12-14T09:04:00.000Z");
    }, 120_000);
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
