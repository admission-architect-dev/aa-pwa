import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createApplicationDefinition } from "@/features/applications/server/applications";
import { BookingModel } from "@/features/bookings/server/booking.model";
import { adminDashboard, counsellorDashboard, parentDashboard, studentDashboard } from "@/features/dashboards/server/dashboards";
import { completeWalkthroughDefinition, downloadGuideDefinition, guidesFor, saveTipDefinition, shouldShowWalkthrough, tipText, uploadGuideDefinition } from "@/features/help/server/help";
import { LeadModel } from "@/features/leads/server/lead.model";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
const pdf = (text: string) => new Uint8Array(Buffer.from(`%PDF-1.4\n${text}\n%%EOF`, "latin1"));

async function booking(mentorId: string, studentId: string, startAt: string, status = "confirmed") {
  const id = crypto.randomUUID();
  await BookingModel.collection.insertOne({ _id: id as never, mentorId, studentId, bookedBy: studentId, idempotencyKey: id, status, startAt: new Date(startAt), endAt: new Date(new Date(startAt).getTime() + 3_600_000), sessionName: "Strategy call" });
}

async function lead(ownerId: string | null, name: string, slaDueAt: string) {
  const now = new Date();
  await LeadModel.collection.insertOne({ _id: crypto.randomUUID() as never, name, email: `${name.toLowerCase()}@example.com`, status: "new", ownerId, slaDueAt: new Date(slaDueAt), createdAt: now, updatedAt: now });
}

describe("DASH role dashboards and HELP", () => {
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

  it("student dashboard: next steps, deadlines and sessions come from the student's own data", async () => {
    const student = await makeUser("student");
    const mentor = await makeUser("mentor", { name: "Mentor Mona" });
    await booking(mentor.id, student.id, "2026-12-03T10:00:00Z");
    expectOk(await runAs(createApplicationDefinition, { universityName: "University of Leeds", courseName: "MSc", country: "GB", intake: { month: 9, year: 2027 }, route: "ucas", deadline: "2026-12-20" }, student, deps));
    const data = await studentDashboard(student, time.clock.now());
    expect(data.nextSteps.map((step) => step.href)).toEqual(expect.arrayContaining(["/profile", "/career-test"]));
    expect(data.nextSteps.map((step) => step.href)).not.toContain("/mentorship");
    expect(data.deadlines[0]).toMatchObject({ label: "University of Leeds deadline", daysLeft: 20 });
    expect(data.sessions[0]).toMatchObject({ withName: "Mentor Mona" });
    expect(data.applications.total).toBe(1);
    // Another student sees none of it.
    const other = await studentDashboard(await makeUser("student"), time.clock.now());
    expect(other).toMatchObject({ deadlines: [], sessions: [], applications: { total: 0 } });
  });

  it("DASH-01: a counsellor sees only assigned students and their own enquiries", async () => {
    const mentor = await makeUser("mentor");
    const mine = await makeUser("student", { name: "Assigned Ali" });
    const notMine = await makeUser("student", { name: "Other Omar" });
    await booking(mentor.id, mine.id, "2026-11-20T10:00:00Z", "completed");
    await booking(mentor.id, mine.id, "2026-12-01T11:00:00Z");
    await booking((await makeUser("mentor")).id, notMine.id, "2026-12-01T12:00:00Z");
    await lead(mentor.id, "Mine", "2026-12-01T12:00:00Z");
    await lead(null, "Unassigned", "2026-12-01T12:00:00Z");
    const data = await counsellorDashboard(mentor, time.clock.now());
    expect(data.students.map((student) => student.name)).toEqual(["Assigned Ali"]);
    expect(data.students[0]?.inactive).toBe(true);
    expect(data.leads).toEqual([expect.objectContaining({ name: "Mine", hoursLeft: 3 })]);
    expect(data.today.map((session) => session.withName)).toEqual(["Assigned Ali"]);
  });

  it("parent dashboard shows only linked children, read-only", async () => {
    const parent = await makeUser("parent");
    const child = await makeUser("student", { name: "Child Chand" });
    await makeUser("student", { name: "Stranger" });
    await GuardianLinkModel.collection.insertOne({ _id: crypto.randomUUID() as never, guardianId: parent.id, studentId: child.id, status: "accepted", consentAt: new Date(), ip: null, userAgent: null, policyVersion: "1" });
    const data = await parentDashboard(parent, time.clock.now());
    expect(data.children.map((entry) => entry.name)).toEqual(["Child Chand"]);
    expect(Object.keys(data.children[0]!)).toEqual(["id", "name", "sessions", "applications", "payments"]);
  });

  it("admin tiles count the work waiting; only a Super Admin sees spend", async () => {
    await lead(null, "Late", "2026-11-30T09:00:00Z");
    const admin = await adminDashboard(await makeUser("admin"), time.clock.now());
    expect(admin.tiles.find((tile) => tile.label === "Enquiries past 24 hours")).toMatchObject({ value: 1, warn: true });
    expect(admin.superAdmin).toBeNull();
    expect((await adminDashboard(await makeUser("super_admin"), time.clock.now())).superAdmin?.spend).toHaveLength(3);
  });

  it("HELP-01 acceptance: a new guide version replaces the old one; students download the current Student guide only", async () => {
    const editor = await makeUser("content_editor");
    expect(await runAs(uploadGuideDefinition, { audience: "student", title: "Student guide", version: "1.0", appVersion: "2026.12.1", body: new Uint8Array([1, 2, 3]) }, editor, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(uploadGuideDefinition, { audience: "student", title: "Student guide", version: "1.0", appVersion: "2026.12.1", body: pdf("v1") }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 403 });
    const first = expectOk(await runAs(uploadGuideDefinition, { audience: "student", title: "Student guide", version: "1.0", appVersion: "2026.12.1", body: pdf("v1") }, editor, deps));
    const second = expectOk(await runAs(uploadGuideDefinition, { audience: "student", title: "Student guide", version: "1.1", appVersion: "2026.12.2", body: pdf("v2") }, editor, deps));
    const admin = expectOk(await runAs(uploadGuideDefinition, { audience: "admin", title: "Admin guide", version: "1.0", appVersion: "2026.12.2", body: pdf("admin") }, editor, deps));
    const student = await makeUser("student");
    expect((await guidesFor("student")).map((guide) => [guide.title, guide.version, guide.appVersion])).toEqual([["Student guide", "1.1", "2026.12.2"]]);
    const file = expectOk(await runAs(downloadGuideDefinition, { guideId: second.guideId }, student, deps));
    expect(Buffer.from(file.bytes).toString("latin1")).toContain("v2");
    expect(await runAs(downloadGuideDefinition, { guideId: first.guideId }, student, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await runAs(downloadGuideDefinition, { guideId: admin.guideId }, student, deps)).toMatchObject({ ok: false, status: 404 });
    expect((await guidesFor("admin")).map((guide) => guide.title)).toEqual(expect.arrayContaining(["Admin guide", "Student guide"]));
  });

  it("HELP-03 acceptance: a new student sees the walkthrough once and can replay it; tips are edited in the studio", async () => {
    const student = await makeUser("student");
    expect(await shouldShowWalkthrough(student)).toBe(true);
    expectOk(await runAs(completeWalkthroughDefinition, {}, student, deps));
    expectOk(await runAs(completeWalkthroughDefinition, {}, student, deps));
    expect(await shouldShowWalkthrough(student)).toBe(false);
    expect(await shouldShowWalkthrough(await makeUser("mentor"))).toBe(true);

    expect(await tipText("cas")).toMatch(/Confirmation of Acceptance/);
    expect(await runAs(saveTipDefinition, { key: "cas", text: "A reference number from your UK university for the visa." }, student, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(saveTipDefinition, { key: "cas", text: "A reference number from your UK university for the visa." }, await makeUser("content_editor"), deps));
    expect(await tipText("cas")).toBe("A reference number from your UK university for the visa.");
    expect(await tipText("not-a-tip")).toBeNull();
  });
});
