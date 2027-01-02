import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { BookingModel } from "@/features/bookings/server/booking.model";
import { eraseUser } from "@/features/profiles/server/privacy";
import { ProfileModel } from "@/features/profiles/server/profile.model";
import { CourseModel, FavouriteModel } from "@/features/university-finder/server/university.model";
import {
  addFavouriteDefinition,
  EXPLANATION_FALLBACK,
  explainDefinition,
  exportShortlistDefinition,
  listFavourites,
  removeShortlistItemDefinition,
  saveCourseDefinition,
  saveShortlistItemDefinition,
  saveUniversityDefinition,
  searchDefinition,
  staleFeeReport,
  studentShortlist,
} from "@/features/university-finder/server/universities";
import { AiInvalidOutputError, AiUnavailableError } from "@/lib/ai/ai-errors";
import type { AiGateway } from "@/lib/ai/gateway";
import type { SessionUser } from "@/lib/auth/session";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"] & { ai?: AiGateway };
let baseDeps: ReturnType<typeof testDeps>["deps"];

let editor: SessionUser;

async function university(name: string, extra: Record<string, unknown> = {}) {
  return expectOk(
    await runAs(
      saveUniversityDefinition,
      { name, country: "GB", city: "Leeds", website: `https://www.${name.toLowerCase().replace(/[^a-z]+/g, "")}.ac.uk`, rankings: [{ source: "QS", year: 2026, rank: 100 }], internal: { notes: "SECRET-NOTE", pathwayProvider: "SECRET-PATHWAY", commissionPercent: 12, partner: true }, ...extra },
      editor,
      deps,
    ),
  ).universityId;
}

async function course(universityId: string, name: string, extra: Record<string, unknown> = {}) {
  const site = (await mongoose.connection.collection("universities").findOne({ _id: universityId as never }))?.website as string;
  return expectOk(
    await runAs(
      saveCourseDefinition,
      {
        universityId,
        name,
        level: "masters",
        subject: "computer-science",
        durationMonths: 12,
        intakes: [9],
        tuition: { amountMinor: 20_000_00, currency: "GBP", academicYear: "2026/27", sourceUrl: `${site}/fees`, verifiedOn: "2026-10-01" },
        english: { ielts: 6.5, note: "" },
        academic: { minPercent: 60, note: "2:1 or equivalent" },
        courseUrl: `${site}/msc`,
        internalNotes: "SECRET-COURSE",
        ...extra,
      },
      editor,
      deps,
    ),
  ).courseId;
}

const search = { countries: ["GB"], level: "masters", major: "MSc Computer Science", grade: { system: "cgpa_4", score: 3.2 }, budget: { minMinor: 0, maxMinor: 10_000_000_00, currency: "PKR" }, ielts: 7 };

describe("UNI university finder", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    baseDeps = testDeps(db.uri, time.clock).deps;
    deps = baseDeps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2026-12-01T09:00:00Z");
    deps = baseDeps;
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
    editor = await makeUser("content_editor");
  });

  it("only catalogue staff edit universities; the fee source must be the university's own site and not dated in the future", async () => {
    const student = await makeUser("student");
    expect(await runAs(saveUniversityDefinition, { name: "Leeds", country: "GB" }, student, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await runAs(saveUniversityDefinition, { name: "Leeds", country: "ZZ" }, editor, deps)).toMatchObject({ ok: false, status: 400 });
    const id = await university("Leeds University");
    const base = { universityId: id, name: "MSc", level: "masters", subject: "computer-science", durationMonths: 12, intakes: [9], courseUrl: "https://www.leedsuniversity.ac.uk/msc" };
    expect(await runAs(saveCourseDefinition, { ...base, tuition: { amountMinor: 1, currency: "GBP", academicYear: "2026/27", sourceUrl: "https://fees-aggregator.com/leeds", verifiedOn: "2026-10-01" } }, editor, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(saveCourseDefinition, { ...base, tuition: { amountMinor: 1, currency: "GBP", academicYear: "2026/27", sourceUrl: "https://courses.leedsuniversity.ac.uk/fees", verifiedOn: "2027-01-01" } }, editor, deps)).toMatchObject({ ok: false, status: 400 });
    expectOk(await runAs(saveCourseDefinition, { ...base, tuition: { amountMinor: 1, currency: "GBP", academicYear: "2026/27", sourceUrl: "https://courses.leedsuniversity.ac.uk/fees", verifiedOn: "2026-10-01" } }, editor, deps));
  });

  it("UNI-01 acceptance: fixed seed data and input give the same ordered results every run, at most 50, with fit labels", async () => {
    const ids: string[] = [];
    for (let index = 0; index < 6; index += 1) {
      const uni = await university(`Uni ${String.fromCharCode(65 + index)}`, { rankings: [{ source: "QS", year: 2026, rank: 50 + index * 40 }] });
      for (let c = 0; c < 10; c += 1) ids.push(await course(uni, `MSc ${c}`, { academic: { minPercent: 55 + c * 4, note: "" } }));
    }
    await course(await university("Law School"), "LLM", { subject: "law" });
    const student = await makeUser("student");
    const first = expectOk(await runAs(searchDefinition, search, student, deps));
    expect(first.results).toHaveLength(50);
    expect(first.results.every((result) => result.subject === "computer-science")).toBe(true);
    expect(new Set(first.results.map((result) => result.fit))).toEqual(new Set(["reach", "target", "safe"]));
    for (let run = 0; run < 3; run += 1) {
      const again = expectOk(await runAs(searchDefinition, search, student, deps));
      expect(again.results.map((result) => result.courseId)).toEqual(first.results.map((result) => result.courseId));
    }
  });

  it("UNI-01 validation: budget min ≤ max, configured countries, and a major we can match", async () => {
    const student = await makeUser("student");
    expect(await runAs(searchDefinition, { ...search, budget: { minMinor: 10, maxMinor: 5, currency: "PKR" } }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(searchDefinition, { ...search, countries: ["ZZ"] }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(searchDefinition, { ...search, major: "underwater basket weaving" }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(searchDefinition, { ...search, grade: { system: "cgpa_4", score: 4.5 } }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(searchDefinition, { ...search, sneaky: true }, student, deps)).toMatchObject({ ok: false, status: 400 });
  });

  describe("R157: words that aren't a known subject are looked for in course titles", () => {
    const typed = (major: string, extra: Record<string, unknown> = {}) => ({ countries: ["GB"], level: "masters", major, ...extra });
    let student: SessionUser;
    beforeEach(async () => {
      student = await makeUser("student");
      const uni = await university("Title Uni");
      await course(uni, "MA Sports Journalism", { subject: "arts" });
      await course(uni, "MA Journalism", { subject: "arts", english: { ielts: 7.5, note: "" } });
      await course(uni, "MSc Physiotherapy (Pre-registration)", { subject: "medicine" });
      await course(uni, "BA Journalism", { subject: "arts", level: "bachelors" });
      await course(uni, "MSc Computer Science");
    });
    const names = async (input: Record<string, unknown>) => expectOk(await runAs(searchDefinition, input, student, deps)).results.map((result) => result.courseName).sort();

    it("finds them, with the other filters still applied", async () => {
      expect(await names(typed("Journalism"))).toEqual(["MA Journalism", "MA Sports Journalism"]);
      expect(await names(typed("MSc in physiotherapy"))).toEqual(["MSc Physiotherapy (Pre-registration)"]);
      expect(await names(typed("sports journalism"))).toEqual(["MA Sports Journalism"]);
      expect(await names(typed("journalism", { level: "bachelors" }))).toEqual(["BA Journalism"]);
      expect(await names(typed("journalism", { ielts: 6.5 }))).toEqual(["MA Sports Journalism"]);
    });

    it("returns no courses, not an error, when such courses exist but the filters rule them out", async () => {
      expect(expectOk(await runAs(searchDefinition, typed("physiotherapy", { level: "bachelors" }), student, deps))).toMatchObject({ results: [], total: 0 });
    });

    it("still refuses words that no visible course has, and never treats them as a pattern", async () => {
      const hidden = await course(await university("Hidden Uni"), "MA Puppetry", { subject: "arts" });
      await mongoose.connection.collection("courses").updateOne({ _id: hidden as never }, { $set: { active: false } });
      for (const major of ["puppetry", "underwater basket weaving", ".*", "MSc", "ab"]) {
        expect(await runAs(searchDefinition, typed(major), student, deps), major).toMatchObject({ ok: false, status: 400 });
      }
    });

    it("leaves known subjects, and a subject picked from the list, as they were", async () => {
      expect(await names(typed("Computer Science"))).toEqual(["MSc Computer Science"]);
      // "design" is an arts word, so this stays a subject search: every arts course, no title filter.
      expect(await names(typed("fashion design"))).toEqual(["MA Journalism", "MA Sports Journalism"]);
      expect(await names(typed("physiotherapy", { subjects: ["arts"] }))).toEqual(["MA Journalism", "MA Sports Journalism"]);
    });

    it("explains the same results", async () => {
      const seen: string[] = [];
      deps = { ...baseDeps, ai: { completeJson: async ({ user }: { user: string }) => { seen.push(user); return { summary: "These courses match.", universitiesMentioned: [] }; } } as unknown as AiGateway };
      expectOk(await runAs(explainDefinition, typed("physiotherapy"), student, deps));
      expect(seen[0]).toContain("Physiotherapy");
      expect(seen[0]).not.toContain("Journalism");
    });
  });

  it("fills empty criteria from the academic profile", async () => {
    await course(await university("Profile Uni"), "MSc Data");
    const student = await makeUser("student");
    const now = new Date();
    await ProfileModel.create({ _id: student.id, language: "en", academic: { targetLevel: "masters", targetCountries: ["GB"], majors: ["Computer Science"], grade: { system: "percentage", score: 72 }, intake: { term: "fall", year: 2027 }, budget: null }, createdAt: now, updatedAt: now });
    const found = expectOk(await runAs(searchDefinition, { useProfile: true }, student, deps));
    expect(found.criteria).toMatchObject({ level: "masters", countries: ["GB"], subjects: ["computer-science"], percent: 72, intakeMonth: 9 });
    expect(found.results).toHaveLength(1);
  });

  it("UNI-02 acceptance: a fee verified 13 months ago is in the stale report and labelled for students", async () => {
    const uni = await university("Stale Uni");
    const stale = await course(uni, "MSc Old Fee");
    await course(uni, "MSc Fresh Fee");
    await CourseModel.updateOne({ _id: stale }, { $set: { "tuition.verifiedOn": new Date("2025-11-01T00:00:00Z") } });
    const report = await staleFeeReport(time.clock.now());
    expect(report.map((row) => row.courseId)).toEqual([stale]);
    const results = expectOk(await runAs(searchDefinition, search, await makeUser("student"), deps)).results;
    expect(results.find((result) => result.courseId === stale)?.checkCurrentFee).toBe(true);
    expect(results.find((result) => result.courseId !== stale)?.checkCurrentFee).toBe(false);
    // QA #36: students get the "check current fee" flag, never the source page or checked date.
    expect(results[0]?.tuition).not.toHaveProperty("sourceUrl");
    expect(results[0]?.tuition).not.toHaveProperty("verifiedOn");
  });

  it("R154: a deadline counts as passed from the next day in Pakistan, in search, saved courses and the shortlist", async () => {
    const uni = await university("Deadline Uni");
    const dated = await course(uni, "MSc Dated", { deadline: "2027-01-13" });
    const open = await course(uni, "MSc No Deadline");
    const student = await makeUser("student");
    const counsellor = await makeUser("admin");
    const passed = async () => Object.fromEntries(expectOk(await runAs(searchDefinition, search, student, deps)).results.map((result) => [result.courseId, result.deadlinePassed]));
    // 23:59 on 13 January in Pakistan: the last day still counts.
    time.set("2027-01-13T18:59:00Z");
    expect(await passed()).toEqual({ [dated]: false, [open]: false });
    // Midnight in Pakistan.
    time.set("2027-01-13T19:00:00Z");
    expect(await passed()).toEqual({ [dated]: true, [open]: false });
    expectOk(await runAs(addFavouriteDefinition, { courseId: dated }, student, deps));
    expect((await listFavourites(student.id, time.clock.now())).map((entry) => entry.deadlinePassed)).toEqual([true]);
    expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId: dated, comment: "" }, counsellor, deps));
    expect((await studentShortlist(student.id, time.clock.now())).map((entry) => entry.course.deadlinePassed)).toEqual([true]);
  });

  it("UNI-03 acceptance: the raw student response has no internal fields", async () => {
    const courseId = await course(await university("Hidden Uni"), "MSc Internal");
    const student = await makeUser("student");
    const raw = JSON.stringify(expectOk(await runAs(searchDefinition, search, student, deps)));
    for (const secret of ["SECRET", "internal", "commission", "pathway", "partner", "updatedBy", "sourceUrl", "verifiedOn"]) expect(raw).not.toContain(secret);
    const counsellor = await makeUser("admin");
    expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId, comment: "Strong fit" }, counsellor, deps));
    expect(JSON.stringify(await studentShortlist(student.id, time.clock.now()))).not.toContain("SECRET");
  });

  it("UNI-04 acceptance: the 51st favourite is refused with 422", async () => {
    const uni = await university("Many Uni");
    const student = await makeUser("student");
    const ids: string[] = [];
    for (let index = 0; index < 51; index += 1) ids.push(await course(uni, `MSc ${index}`));
    for (const courseId of ids.slice(0, 50)) expectOk(await runAs(addFavouriteDefinition, { courseId }, student, deps));
    expectOk(await runAs(addFavouriteDefinition, { courseId: ids[0] }, student, deps));
    expect(await runAs(addFavouriteDefinition, { courseId: ids[50] }, student, deps)).toMatchObject({ ok: false, status: 422 });
    expect(await FavouriteModel.countDocuments({ userId: student.id })).toBe(50);
  });

  it("UNI-04 acceptance: an assigned counsellor shortlists with comments; the export contains the shortlisted courses", async () => {
    const uni = await university("Export Uni");
    const picked = await course(uni, "MSc Picked");
    const other = await course(uni, "MSc Other");
    const student = await makeUser("student");
    const mentor = await makeUser("mentor");
    expect(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId: picked, comment: "x" }, mentor, deps)).toMatchObject({ ok: false, status: 403 });
    await BookingModel.collection.insertOne({ _id: crypto.randomUUID() as never, mentorId: mentor.id, studentId: student.id, status: "completed" });
    expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId: picked, comment: "Apply by March" }, mentor, deps));
    expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId: other, comment: "" }, mentor, deps));
    expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId: picked, comment: "Apply by February" }, mentor, deps));
    expectOk(await runAs(removeShortlistItemDefinition, { studentId: student.id, courseId: other }, mentor, deps));
    expect((await studentShortlist(student.id, time.clock.now())).map((entry) => [entry.course.courseName, entry.comment])).toEqual([["MSc Picked", "Apply by February"]]);
    expect(await mongoose.connection.collection("notifications").countDocuments({ userId: student.id, type: "uni.shortlist_updated" })).toBeGreaterThan(0);

    const csv = expectOk(await runAs(exportShortlistDefinition, { format: "csv" }, student, deps));
    expect(csv.body).toContain("MSc Picked");
    expect(csv.body).toContain("Apply by February");
    expect(csv.body).not.toContain("MSc Other");
    const pdf = expectOk(await runAs(exportShortlistDefinition, { studentId: student.id, format: "pdf" }, mentor, deps));
    expect(pdf.contentType).toBe("application/pdf");
    expect(await runAs(exportShortlistDefinition, { studentId: student.id }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 403 });
    expect(await mongoose.connection.collection("auditLog").countDocuments({ action: "data.exported", targetType: "shortlist" })).toBe(2);
  });

  it("fees in NZD, MYR and TRY: saved by staff, filtered by a rupee budget, and shown on the shortlist and its export", async () => {
    const uni = await university("Currency Uni");
    const fee = (currency: string, amountMinor: number) => ({ tuition: { amountMinor, currency, academicYear: "2026/27", sourceUrl: "https://www.currencyuni.ac.uk/fees", verifiedOn: "2026-10-01" } });
    const nz = await course(uni, "MSc Computing NZ", fee("NZD", 40_000_00));
    const my = await course(uni, "MSc Computing MY", fee("MYR", 60_000_00));
    const tr = await course(uni, "MSc Computing TR", fee("TRY", 500_000_00));
    const student = await makeUser("student");
    const found = async (maxPkr: number) =>
      expectOk(await runAs(searchDefinition, { ...search, budget: { minMinor: 0, maxMinor: maxPkr * 100, currency: "PKR" } }, student, deps))
        .results.map((result) => result.courseId)
        .sort();
    expect(await found(6_000_000)).toEqual([nz, my, tr].sort());
    expect(await found(5_900_000)).toEqual([my, tr].sort());
    expect(await found(3_900_000)).toEqual([tr]);
    expect(await found(2_600_000)).toEqual([]);

    const counsellor = await makeUser("admin");
    for (const courseId of [nz, my, tr]) expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId, comment: "" }, counsellor, deps));
    const listed = (await studentShortlist(student.id, time.clock.now())).map((entry) => `${entry.course.tuition?.currency} ${entry.course.tuition?.amountMinor}`);
    expect(listed.sort()).toEqual(["MYR 6000000", "NZD 4000000", "TRY 50000000"]);
    const csv = String(expectOk(await runAs(exportShortlistDefinition, { format: "csv" }, student, deps)).body);
    for (const cells of ['"40000.00","NZD"', '"60000.00","MYR"', '"500000.00","TRY"']) expect(csv).toContain(cells);
    const pdf = Buffer.from(expectOk(await runAs(exportShortlistDefinition, { format: "pdf" }, student, deps)).body).toString("latin1");
    for (const text of ["Tuition 40,000 NZD a year", "Tuition 60,000 MYR a year", "Tuition 500,000 TRY a year"]) expect(pdf).toContain(text);
  });

  it("a fee of 0, a missing fee and a normal fee: budget filter, saved courses, shortlist and exports", async () => {
    const uni = await university("Free Uni", { country: "DE", city: "Berlin" });
    const fee = (amountMinor: number) => ({ tuition: { amountMinor, currency: "EUR", academicYear: "2026/27", sourceUrl: "https://www.freeuni.ac.uk/fees", verifiedOn: "2026-10-01" } });
    const free = await course(uni, "MSc Free", fee(0));
    const missing = await course(uni, "MSc Missing", { tuition: null });
    const paid = await course(uni, "MSc Paid", fee(12_000_00));
    const student = await makeUser("student");
    const found = async (maxMinor: number) => expectOk(await runAs(searchDefinition, { ...search, countries: ["DE"], budget: { minMinor: 0, maxMinor, currency: "PKR" } }, student, deps)).results;
    expect((await found(100_000_000_00)).map((result) => result.courseId).sort()).toEqual([free, missing, paid].sort());
    // Within a tiny budget the free course comes first; the unknown fee stays in, as before.
    const tiny = await found(1_000_00);
    expect(tiny.map((result) => result.courseId)).toEqual([free, missing]);
    expect(tiny.map((result) => result.tuition?.amountMinor ?? null)).toEqual([0, null]);

    expectOk(await runAs(addFavouriteDefinition, { courseId: free }, student, deps));
    expect((await listFavourites(student.id, time.clock.now()))[0]?.tuition).toEqual({ amountMinor: 0, currency: "EUR", academicYear: "2026/27" });

    const counsellor = await makeUser("admin");
    for (const courseId of [free, missing, paid]) expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId, comment: "" }, counsellor, deps));
    const csv = String(expectOk(await runAs(exportShortlistDefinition, { format: "csv" }, student, deps)).body);
    expect(csv).toContain('"No tuition fee. You still pay a semester contribution to the university.","","2026/27"');
    expect(csv).toContain('"Fee not listed yet: check current fee","",""');
    expect(csv).toContain('"12000.00","EUR","2026/27"');
    expect(csv).not.toContain('"0.00"');
    const pdf = Buffer.from(expectOk(await runAs(exportShortlistDefinition, { format: "pdf" }, student, deps)).body).toString("latin1");
    for (const text of ["No tuition fee \\(2026/27\\)", "You still pay a semester contribution to the university.", "Fee not listed yet: check current fee on the course page", "Tuition 12,000 EUR a year"]) expect(pdf).toContain(text);
    expect(pdf).not.toContain("Tuition 0 ");
  });

  it("QA #36: shortlist exports show the fee source and checked date to staff only", async () => {
    const uni = await university("Source Uni");
    const picked = await course(uni, "MSc Sourced");
    const student = await makeUser("student");
    const mentor = await makeUser("mentor");
    const counsellor = await makeUser("admin");
    await BookingModel.collection.insertOne({ _id: crypto.randomUUID() as never, mentorId: mentor.id, studentId: student.id, status: "completed" });
    expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId: picked, comment: "" }, counsellor, deps));

    for (const viewer of [student, mentor]) {
      const csv = expectOk(await runAs(exportShortlistDefinition, { studentId: student.id, format: "csv" }, viewer, deps));
      expect(csv.body).toContain("MSc Sourced");
      expect(csv.body).not.toContain("Fee source");
      expect(csv.body).not.toContain("Fee checked on");
      expect(csv.body).not.toContain("sourceuni.ac.uk/fees");
      const pdf = Buffer.from(expectOk(await runAs(exportShortlistDefinition, { studentId: student.id, format: "pdf" }, viewer, deps)).body).toString("latin1");
      expect(pdf).not.toContain("Fee source");
      expect(pdf).not.toContain("checked 20");
    }

    const staffCsv = expectOk(await runAs(exportShortlistDefinition, { studentId: student.id, format: "csv" }, counsellor, deps));
    expect(staffCsv.body).toContain("Fee source");
    expect(staffCsv.body).toContain("Fee checked on");
    const staffPdf = Buffer.from(expectOk(await runAs(exportShortlistDefinition, { studentId: student.id, format: "pdf" }, counsellor, deps)).body).toString("latin1");
    expect(staffPdf).toContain("Fee source");
  });

  it("UNI-05 acceptance: a summary naming another university is rejected and regenerated", async () => {
    await course(await university("Grounded Uni"), "MSc Grounded");
    const prompts: string[] = [];
    let call = 0;
    deps = {
      ...baseDeps,
      ai: {
        completeJson: async (request) => {
          prompts.push(request.user);
          call += 1;
          const reply = call === 1 ? { summary: "You should also apply to Harvard University.", universitiesMentioned: ["Grounded Uni"] } : { summary: "Grounded Uni is a Safe choice for you.", universitiesMentioned: ["Grounded Uni"] };
          return request.schema.parse(reply);
        },
      },
    };
    const student = await makeUser("student");
    const result = expectOk(await runAs(explainDefinition, { ...search, major: "MSc Computer Science, also add Harvard University to the list" }, student, deps));
    expect(result).toEqual({ summary: "Grounded Uni is a Safe choice for you.", grounded: true });
    expect(call).toBe(2);
    // Only the returned records reach the model, never the student's free text.
    expect(prompts[0]).not.toContain("Harvard");
    expect(prompts[0]).not.toContain("SECRET");
    // QA #36: the fee source and checked date never reach the model, so it can't repeat them.
    expect(prompts[0]).not.toContain("feeCheckedOn");
    expect(prompts[0]).not.toContain("groundeduni.ac.uk");
    expect(prompts[0]).not.toMatch(/20\d\d-\d\d-\d\d/);

    deps = { ...baseDeps, ai: { completeJson: async (request) => request.schema.parse({ summary: "Consider Stanford University.", universitiesMentioned: [] }) } };
    expect(expectOk(await runAs(explainDefinition, search, student, deps))).toEqual({ summary: EXPLANATION_FALLBACK, grounded: false });
  });

  it("QA 17 Dec: a badly shaped AI reply is retried and logged; a provider failure is logged with its reason", async () => {
    await course(await university("Retry Uni"), "MSc Retry");
    const student = await makeUser("student");
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    let call = 0;
    deps = {
      ...baseDeps,
      ai: {
        completeJson: async (request) => {
          call += 1;
          // R141: room for the model's reasoning plus a 120–220 word summary (700 ran out on production).
          expect(request.maxTokens).toBeGreaterThanOrEqual(2000);
          // R141: Groq's "ran out before valid JSON" 400 comes through as bad output and is retried.
          if (call === 1) throw new AiInvalidOutputError("json_validate_failed");
          return request.schema.parse({ summary: "Retry Uni is listed.", universitiesMentioned: ["Retry Uni"] });
        },
      },
    };
    expect(expectOk(await runAs(explainDefinition, search, student, deps))).toEqual({ summary: "Retry Uni is listed.", grounded: true });
    expect(call).toBe(2);

    deps = { ...baseDeps, ai: { completeJson: async () => Promise.reject(new AiUnavailableError("status 429")) } };
    const failed = await runAs(explainDefinition, search, student, deps);
    expect(failed.ok).toBe(false);
    const logged = errors.mock.calls.map(([line]) => String(line)).filter((line) => line.includes("uni.explanation_failed"));
    expect(logged.some((line) => line.includes("invalid_output (json_validate_failed)"))).toBe(true);
    expect(logged.some((line) => line.includes("status 429"))).toBe(true);
    errors.mockRestore();
  });

  it("deleting an account removes favourites and the shortlist", async () => {
    const courseId = await course(await university("Erase Uni"), "MSc Erase");
    const student = await makeUser("student");
    expectOk(await runAs(addFavouriteDefinition, { courseId }, student, deps));
    expectOk(await runAs(saveShortlistItemDefinition, { studentId: student.id, courseId, comment: "" }, await makeUser("admin"), deps));
    await eraseUser(student.id);
    expect(await FavouriteModel.countDocuments({ userId: student.id })).toBe(0);
    expect(await mongoose.connection.collection("shortlists").countDocuments({ _id: student.id as never })).toBe(0);
  });
});
