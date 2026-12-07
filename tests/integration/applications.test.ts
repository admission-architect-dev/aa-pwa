import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ApplicationModel } from "@/features/applications/server/application.model";
import {
  approveChecklistItemDefinition,
  calendarFeedDefinition,
  createApplicationDefinition,
  createCalendarFeedDefinition,
  getApplication,
  listApplications,
  revokeCalendarFeedDefinition,
  runApplicationsJob,
  updateApplicationDefinition,
} from "@/features/applications/server/applications";
import { BookingModel } from "@/features/bookings/server/booking.model";
import { DocumentModel } from "@/features/document-vault/server/document.model";
import { eraseUser } from "@/features/profiles/server/privacy";
import type { SessionUser } from "@/lib/auth/session";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];

const base = { universityName: "University of Leeds", courseName: "MSc Data Science", country: "GB", intake: { month: 9, year: 2027 }, route: "ucas", deadline: "2027-01-15" };

async function uploaded(student: SessionUser, typeKey: string, slot = 1) {
  const now = new Date();
  await DocumentModel.create([{ ownerId: student.id, typeKey, slot, latestVersion: 1, review: "pending", reviewNote: null, reviewedBy: null, sharedWithMentors: true, createdAt: now, updatedAt: now }]);
}

/** Uploads a file for every line on the application's checklist (QA #20 needs this before "ready"). */
async function uploadChecklist(student: SessionUser, applicationId: string) {
  const record = await ApplicationModel.findById(applicationId).lean();
  for (const line of record?.checklist ?? []) await uploaded(student, line.typeKey, line.slot);
}

describe("APP application tracker", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2026-12-01T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("APP-01 acceptance: an invalid status is 422 and each status change is recorded", async () => {
    const student = await makeUser("student");
    expect(await runAs(createApplicationDefinition, { ...base, status: "accepted_maybe" }, student, deps)).toMatchObject({ ok: false, status: 422 });
    const { applicationId } = expectOk(await runAs(createApplicationDefinition, base, student, deps));
    expectOk(await runAs(updateApplicationDefinition, { applicationId, ...base, status: "documents_pending" }, student, deps));
    expectOk(await runAs(updateApplicationDefinition, { applicationId, ...base, status: "documents_pending", decisionNote: "same status" }, student, deps));
    await uploadChecklist(student, applicationId);
    expectOk(await runAs(updateApplicationDefinition, { applicationId, ...base, status: "submitted" }, student, deps));
    expect(await runAs(updateApplicationDefinition, { applicationId, ...base, status: "nope" }, student, deps)).toMatchObject({ ok: false, status: 422 });
    const record = await ApplicationModel.findById(applicationId).lean();
    expect(record?.history.map((entry) => entry.status)).toEqual(["planning", "documents_pending", "submitted"]);
  });

  it("APP-01: the deadline must be in the future unless it's an import, which is flagged", async () => {
    const student = await makeUser("student");
    expect(await runAs(createApplicationDefinition, { ...base, deadline: "2026-11-01" }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(createApplicationDefinition, { ...base, deadline: "2027-02-30" }, student, deps)).toMatchObject({ ok: false, status: 400 });
    const imported = expectOk(await runAs(createApplicationDefinition, { ...base, deadline: "2026-11-01", imported: true, status: "submitted" }, student, deps));
    expect(imported.deadlineFlagged).toBe(true);
    expect((await listApplications(student.id, time.clock.now()))[0]).toMatchObject({ deadlineFlagged: true });
  });

  it("only the student, an assigned mentor or staff with the permission can see or change it", async () => {
    const student = await makeUser("student");
    const { applicationId } = expectOk(await runAs(createApplicationDefinition, base, student, deps));
    const stranger = await makeUser("student");
    const mentor = await makeUser("mentor");
    expect(await getApplication(stranger, applicationId)).toBeNull();
    expect(await getApplication(mentor, applicationId)).toBeNull();
    expect(await runAs(updateApplicationDefinition, { applicationId, ...base, status: "ready" }, stranger, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await runAs(createApplicationDefinition, { ...base, studentId: student.id }, mentor, deps)).toMatchObject({ ok: false, status: 403 });
    await BookingModel.collection.insertOne({ _id: crypto.randomUUID() as never, mentorId: mentor.id, studentId: student.id, status: "completed" });
    expect(await getApplication(mentor, applicationId)).not.toBeNull();
    expectOk(await runAs(createApplicationDefinition, { ...base, studentId: student.id, universityName: "King's College London" }, mentor, deps));
    expect(await getApplication(await makeUser("admin"), applicationId)).not.toBeNull();
  });

  it("APP-02 acceptance: the checklist comes from the catalogue; a counsellor approves, the student sees it and can't approve", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    const { applicationId } = expectOk(await runAs(createApplicationDefinition, base, student, deps));
    const detail = await getApplication(student, applicationId);
    expect(detail?.checklist.map((item) => item.title)).toEqual(["Academic Documents 1", "Academic Documents 2", "Academic Documents 3", "Academic Documents 4", "Academic Documents 5", "Personal Statement", "Academic Recommendation 1", "Academic Recommendation 2", "CV", "Passport", "IELTS Report"]);
    expect(detail?.checklist.every((item) => item.status === "missing")).toBe(true);
    expect(detail?.canApprove).toBe(false);

    const approve = { applicationId, typeKey: "personal-statement", slot: 1, approved: true };
    expect(await runAs(approveChecklistItemDefinition, approve, admin, deps)).toMatchObject({ ok: false, status: 409 });
    await uploaded(student, "personal-statement");
    expect((await getApplication(student, applicationId))?.checklist.find((item) => item.typeKey === "personal-statement")?.status).toBe("uploaded");
    expect(await runAs(approveChecklistItemDefinition, approve, student, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(approveChecklistItemDefinition, approve, admin, deps));
    expect((await getApplication(student, applicationId))?.checklist.find((item) => item.typeKey === "personal-statement")?.status).toBe("approved");
    expect((await listApplications(student.id, time.clock.now()))[0]).toMatchObject({ checklistDone: 1, checklistTotal: 11 });
  });

  it("APP-02: destination rules apply (a UK-only type isn't added for the US)", async () => {
    const student = await makeUser("student");
    const { applicationId } = expectOk(await runAs(createApplicationDefinition, { ...base, country: "US", route: "common_app" }, student, deps));
    expect((await getApplication(student, applicationId))?.checklist.length).toBe(11);
  });

  it("APP-03 acceptance: a deadline in 7 days sends one reminder only, even when the job runs again", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(createApplicationDefinition, { ...base, deadline: "2027-01-15" }, student, deps));
    const count = () => mongoose.connection.collection("notifications").countDocuments({ userId: student.id, type: "application.deadline" });
    expect((await runApplicationsJob(deps)).reminders).toBe(0);
    time.set("2026-12-17T09:00:00Z"); // 30 days before
    expect((await runApplicationsJob(deps)).reminders).toBe(1);
    time.set("2027-01-08T20:00:00Z"); // under 7 days: 14 was missed (worker down), only the 7-day one goes
    expect((await runApplicationsJob(deps)).reminders).toBe(1);
    expect((await runApplicationsJob(deps)).reminders).toBe(0);
    expect(await Promise.all([runApplicationsJob(deps), runApplicationsJob(deps)])).toEqual([{ reminders: 0 }, { reminders: 0 }]);
    expect(await count()).toBe(2);
    const latest = await mongoose.connection.collection("notifications").find({ userId: student.id }).sort({ _id: -1 }).limit(1).toArray();
    expect(JSON.stringify(latest[0])).toContain("7");
  });

  it("APP-03: no reminders once submitted", async () => {
    const student = await makeUser("student");
    const { applicationId } = expectOk(await runAs(createApplicationDefinition, base, student, deps));
    await uploadChecklist(student, applicationId);
    expectOk(await runAs(updateApplicationDefinition, { applicationId, ...base, status: "submitted" }, student, deps));
    time.set("2027-01-14T20:00:00Z");
    expect((await runApplicationsJob(deps)).reminders).toBe(0);
  });

  describe("QA #20 status rules for students", () => {
    const move = (user: SessionUser, applicationId: string, status: string) => runAs(updateApplicationDefinition, { applicationId, ...base, status }, user, deps);
    const refused = { ok: false, status: 422, code: "BUSINESS_RULE_VIOLATION" };

    it("can't jump to an offer or enrolled with every document missing (the QA case)", async () => {
      const student = await makeUser("student");
      const { applicationId } = expectOk(await runAs(createApplicationDefinition, base, student, deps));
      for (const status of ["offer_conditional", "offer_unconditional", "enrolled", "interview", "rejected"]) expect(await move(student, applicationId, status)).toMatchObject(refused);
      expect(await move(student, applicationId, "ready")).toMatchObject({ ...refused, message: expect.stringContaining("Upload every document") });
      expect(await move(student, applicationId, "submitted")).toMatchObject(refused);
      expect((await ApplicationModel.findById(applicationId).lean())?.status).toBe("planning");
    });

    it("follows the order once documents are uploaded, and may step back one", async () => {
      const student = await makeUser("student");
      const { applicationId } = expectOk(await runAs(createApplicationDefinition, base, student, deps));
      await uploadChecklist(student, applicationId);
      expectOk(await move(student, applicationId, "ready"));
      expectOk(await move(student, applicationId, "submitted"));
      expectOk(await move(student, applicationId, "ready")); // one step back (a mis-click)
      expectOk(await move(student, applicationId, "submitted"));
      expect(await move(student, applicationId, "enrolled")).toMatchObject(refused);
      expectOk(await move(student, applicationId, "interview"));
      expect(await move(student, applicationId, "planning")).toMatchObject(refused);
      expectOk(await move(student, applicationId, "offer_conditional"));
      expectOk(await move(student, applicationId, "enrolled"));
      // Final: only a counsellor can change it now.
      expect(await move(student, applicationId, "withdrawn")).toMatchObject({ ...refused, message: expect.stringContaining("counsellor") });
    });

    it("can withdraw any time before enrolled; rejected and withdrawn are final", async () => {
      const student = await makeUser("student");
      const first = expectOk(await runAs(createApplicationDefinition, base, student, deps)).applicationId;
      expectOk(await move(student, first, "withdrawn"));
      expect(await move(student, first, "planning")).toMatchObject(refused);
      const second = expectOk(await runAs(createApplicationDefinition, { ...base, universityName: "University of York" }, student, deps)).applicationId;
      await uploadChecklist(student, second);
      expectOk(await move(student, second, "submitted"));
      expectOk(await move(student, second, "rejected"));
      expect(await move(student, second, "submitted")).toMatchObject(refused);
    });

    it("a new application starts early; an earlier one may start up to an offer, never enrolled", async () => {
      const student = await makeUser("student");
      expect(await runAs(createApplicationDefinition, { ...base, status: "submitted" }, student, deps)).toMatchObject(refused);
      expect(await runAs(createApplicationDefinition, { ...base, status: "ready" }, student, deps)).toMatchObject(refused);
      expectOk(await runAs(createApplicationDefinition, { ...base, status: "documents_pending" }, student, deps));
      expectOk(await runAs(createApplicationDefinition, { ...base, universityName: "University of Bath", imported: true, status: "offer_conditional" }, student, deps));
      expect(await runAs(createApplicationDefinition, { ...base, universityName: "University of Bristol", imported: true, status: "enrolled" }, student, deps)).toMatchObject(refused);
    });

    it("counsellors and assigned mentors can still make any change, and it is recorded", async () => {
      const student = await makeUser("student");
      const admin = await makeUser("admin");
      const mentor = await makeUser("mentor");
      await BookingModel.collection.insertOne({ _id: crypto.randomUUID() as never, mentorId: mentor.id, studentId: student.id, status: "completed" });
      const { applicationId } = expectOk(await runAs(createApplicationDefinition, base, student, deps));
      expectOk(await move(admin, applicationId, "enrolled"));
      expectOk(await move(mentor, applicationId, "planning"));
      expectOk(await runAs(createApplicationDefinition, { ...base, studentId: student.id, universityName: "University of Kent", status: "enrolled" }, admin, deps));
      expect((await ApplicationModel.findById(applicationId).lean())?.history.map((entry) => entry.status)).toEqual(["planning", "enrolled", "planning"]);
    });
  });

  it("APP-04 acceptance: the private feed lists deadlines; a revoked token is 404", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(createApplicationDefinition, base, student, deps));
    const { path } = expectOk(await runAs(createCalendarFeedDefinition, {}, student, deps));
    const token = new URL(path, "https://example.com").searchParams.get("token")!;
    const feed = expectOk(await runAs(calendarFeedDefinition, { token }, null, deps));
    expect(feed.text).toContain("BEGIN:VCALENDAR");
    expect(feed.text).toContain("DTSTART;VALUE=DATE:20270115");
    expect(feed.text).toContain("University of Leeds");
    expect(await mongoose.connection.collection("calendarFeeds").findOne({ _id: student.id as never })).not.toHaveProperty("token");
    expectOk(await runAs(revokeCalendarFeedDefinition, {}, student, deps));
    expect(await runAs(calendarFeedDefinition, { token }, null, deps)).toMatchObject({ ok: false, status: 404 });
  });

  it("deleting an account removes applications and the calendar feed", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(createApplicationDefinition, base, student, deps));
    expectOk(await runAs(createCalendarFeedDefinition, {}, student, deps));
    await eraseUser(student.id);
    expect(await ApplicationModel.countDocuments({ studentId: student.id })).toBe(0);
    expect(await mongoose.connection.collection("calendarFeeds").countDocuments({})).toBe(0);
  });
});
