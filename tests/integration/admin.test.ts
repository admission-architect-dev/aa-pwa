import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { changeRoleDefinition, getUserForAdmin, isUnder18, resetTwoStepDefinition, searchUsers, setMentorJobsDefinition, setUserStatusDefinition } from "@/features/admin/server/admin-users";
import { computeReports, exportAuditDay, exportCsvDefinition, listAudit } from "@/features/admin/server/reports";
import { csvCell } from "@/lib/files/csv";
import { recordAudit } from "@/lib/audit/record-audit";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";
import { UserModel } from "@/lib/auth/user.model";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];

describe("ADM and AUD", () => {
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

  it("lets admins tick what a mentor does, and nobody else", async () => {
    const admin = await makeUser("admin");
    const mentor = await makeUser("mentor");
    const student = await makeUser("student");
    expect((await getUserForAdmin(mentor.id, time.clock.now()))?.mentorJobs).toEqual([]);
    expect((await getUserForAdmin(student.id, time.clock.now()))?.mentorJobs).toBeNull();
    expect(expectOk(await runAs(setMentorJobsDefinition, { userId: mentor.id, jobs: ["internship_mentor", "counsellor"] }, admin, deps))).toEqual({ jobs: ["counsellor", "internship_mentor"] });
    expect((await getUserForAdmin(mentor.id, time.clock.now()))?.mentorJobs).toEqual(["counsellor", "internship_mentor"]);
    expect(await AuditEntryModel.exists({ action: "user.mentor_jobs_changed", targetId: mentor.id })).not.toBeNull();
    expect(await runAs(setMentorJobsDefinition, { userId: student.id, jobs: ["counsellor"] }, admin, deps)).toMatchObject({ ok: false, status: 409 });
    expect(await runAs(setMentorJobsDefinition, { userId: mentor.id, jobs: ["boss"] }, admin, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(setMentorJobsDefinition, { userId: mentor.id, jobs: [] }, mentor, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(setMentorJobsDefinition, { userId: mentor.id, jobs: [] }, admin, deps));
    expect((await getUserForAdmin(mentor.id, time.clock.now()))?.mentorJobs).toEqual([]);
  });

  it("searches safely: regex characters are treated as text", async () => {
    await makeUser("student", { name: "Ali Khan", email: "ali@example.com" });
    await makeUser("student", { name: "Sara", email: "sara@example.com" });
    expect((await searchUsers({ q: "ali" }, time.clock.now())).map((user) => user.name)).toEqual(["Ali Khan"]);
    expect(await searchUsers({ q: ".*" }, time.clock.now())).toEqual([]);
    expect((await searchUsers({ q: "", role: "student" }, time.clock.now())).length).toBe(2);
  });

  it("B16: under-18 label from the date of birth on the app clock, and only accepted parents are named", async () => {
    const now = time.clock.now(); // 2026-12-01
    expect(isUnder18("2008-12-02", now)).toBe(true); // 18 tomorrow
    expect(isUnder18("2008-12-01", now)).toBe(false); // 18 today
    expect(isUnder18(null, now)).toBe(false);

    const young = await makeUser("student", { name: "Young Student", dateOfBirth: "2010-05-05" });
    const adult = await makeUser("student", { name: "Adult Student", dateOfBirth: "2000-01-01" });
    const lonely = await makeUser("student", { name: "Lonely Student", dateOfBirth: "2011-02-02" });
    const parent = await makeUser("parent", { name: "Amina Parent" });
    const invited = await makeUser("parent", { name: "Invited Parent" });
    const removed = await makeUser("parent", { name: "Removed Parent" });
    const link = (guardianId: string, studentId: string, status: "pending" | "accepted" | "revoked") =>
      ({ _id: crypto.randomUUID(), guardianId, studentId, status, consentAt: null, ip: null, userAgent: null, policyVersion: "v1", createdAt: now, updatedAt: now });
    await GuardianLinkModel.insertMany([link(parent.id, young.id, "accepted"), link(invited.id, young.id, "pending"), link(removed.id, young.id, "revoked")]);

    const rows = new Map((await searchUsers({ role: "student" }, now)).map((row) => [row.name, row]));
    expect(rows.get("Young Student")).toMatchObject({ under18: true, parentNames: ["Amina Parent"] });
    expect(rows.get("Adult Student")).toMatchObject({ under18: false, parentNames: [] });
    expect(rows.get("Lonely Student")).toMatchObject({ under18: true, parentNames: [] });
    expect(JSON.stringify([...rows.values()])).not.toContain("2010-05-05");

    expect(await getUserForAdmin(young.id, now)).toMatchObject({ under18: true, parentNames: ["Amina Parent"], parents: [{ id: parent.id, name: "Amina Parent" }] });
    expect(await getUserForAdmin(lonely.id, now)).toMatchObject({ under18: true, parents: [] });
    expect((await getUserForAdmin(adult.id, now))?.under18).toBe(false);
  });

  it("B17: the audit log names the person who acted and the person acted on; ids stay; gone accounts say so", async () => {
    const admin = await makeUser("admin", { name: "Sara Admin" });
    const student = await makeUser("student", { name: "Ali Student" });
    const gone = await makeUser("student", { name: "Gone Student" });
    await recordAudit({ actor: { type: "user", id: admin.id, role: "admin" }, action: "b17.user", targetType: "user", targetId: student.id });
    await recordAudit({ actor: { type: "user", id: gone.id, role: "student" }, action: "b17.gone", targetType: "user", targetId: gone.id });
    await recordAudit({ actor: { type: "system", job: "nightly" }, action: "b17.job", targetType: "order", targetId: "order-1" });
    await recordAudit({ actor: { type: "guest" }, action: "b17.guest", targetType: "lead", targetId: null });
    await UserModel.deleteOne({ _id: gone.id });

    const rows = new Map((await listAudit({ action: "b17." })).map((row) => [row.action, row]));
    expect(rows.get("b17.user")).toMatchObject({ actorName: "Sara Admin", actorRole: "admin", actorId: admin.id, targetName: "Ali Student", targetId: student.id, actor: `admin ${admin.id}` });
    expect(rows.get("b17.gone")).toMatchObject({ actorName: "Deleted account", targetName: "Deleted account" });
    expect(rows.get("b17.job")).toMatchObject({ actorName: null, actorId: null, targetName: null, target: "order order-1" });
    expect(rows.get("b17.guest")).toMatchObject({ actorName: null, actor: "guest", targetName: null });
    expect((await listAudit({ actorId: admin.id })).map((row) => row.action)).toEqual(["b17.user"]);
    expect((await listAudit({ targetId: student.id })).map((row) => row.action)).toEqual(["b17.user"]);
  });

  it("suspending signs the person out everywhere and is audited with a reason; staff can't act on a Super Admin", async () => {
    const admin = await makeUser("admin");
    const student = await makeUser("student");
    await mongoose.connection.collection("sessions").insertOne({ _id: "s1" as never, userId: student.id, token: "t1", expiresAt: new Date("2027-01-01") });
    expect(await runAs(setUserStatusDefinition, { userId: student.id, status: "suspended", reason: "no" }, admin, deps)).toMatchObject({ ok: false, status: 400 });
    expectOk(await runAs(setUserStatusDefinition, { userId: student.id, status: "suspended", reason: "Abusive messages" }, admin, deps));
    expect((await UserModel.findById(student.id).lean())?.status).toBe("suspended");
    expect(await mongoose.connection.collection("sessions").countDocuments({ userId: student.id })).toBe(0);
    expect((await listAudit({ targetId: student.id }))[0]).toMatchObject({ action: "user.suspended" });
    expectOk(await runAs(setUserStatusDefinition, { userId: student.id, status: "active", reason: "Appeal accepted" }, admin, deps));

    const boss = await makeUser("super_admin");
    expect(await runAs(setUserStatusDefinition, { userId: boss.id, status: "suspended", reason: "Testing it" }, admin, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await runAs(setUserStatusDefinition, { userId: admin.id, status: "suspended", reason: "Testing it" }, admin, deps)).toMatchObject({ ok: false, status: 403 });
  });

  it("RBAC-03: only a Super Admin changes roles or resets two-step; both are audited", async () => {
    const admin = await makeUser("admin");
    const boss = await makeUser("super_admin");
    const student = await makeUser("student");
    expect(await runAs(changeRoleDefinition, { userId: student.id, role: "mentor" }, admin, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(changeRoleDefinition, { userId: student.id, role: "mentor" }, boss, deps));
    expect((await UserModel.findById(student.id).lean())?.role).toBe("mentor");
    await mongoose.connection.collection("mfaFactors").insertOne({ _id: admin.id as never, secretSealed: "x" });
    expectOk(await runAs(resetTwoStepDefinition, { userId: admin.id }, boss, deps));
    expect((await getUserForAdmin(admin.id, time.clock.now()))?.hasTwoStep).toBe(false);
    expect((await listAudit({ action: "user." })).map((row) => row.action)).toEqual(expect.arrayContaining(["user.role_changed", "user.mfa_reset"]));
  });

  it("ADM-03 acceptance: an export is audited and carries the exporter's id; formulas can't run", async () => {
    const admin = await makeUser("admin");
    await makeUser("student", { name: "=HYPERLINK(\"x\")" });
    const file = expectOk(await runAs(exportCsvDefinition, { kind: "users" }, admin, deps));
    expect(file.csv.split("\r\n")[0]).toContain(`Exported by ${admin.id}`);
    expect(file.csv).toContain(`"${admin.id}"`);
    expect(file.csv).toContain("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(await mongoose.connection.collection("auditLog").countDocuments({ action: "data.exported" })).toBe(1);
    expect(await runAs(exportCsvDefinition, { kind: "users" }, await makeUser("mentor"), deps)).toMatchObject({ ok: false, status: 403 });
    expect(csvCell("+1")).toBe("\"'+1\"");
  });

  it("ADM-03: over 10,000 rows needs a Super Admin", async () => {
    const admin = await makeUser("admin");
    const now = new Date();
    await UserModel.collection.insertMany(Array.from({ length: 10_001 }, (_, index) => ({ _id: `bulk-${index}` as never, name: `User ${index}`, email: `bulk${index}@example.com`, emailVerified: true, role: "student", status: "active", createdAt: now, updatedAt: now })));
    expect(await runAs(exportCsvDefinition, { kind: "users" }, admin, deps)).toMatchObject({ ok: false, status: 403 });
    const boss = await makeUser("super_admin");
    expect(expectOk(await runAs(exportCsvDefinition, { kind: "users" }, boss, deps)).csv.split("\r\n").length).toBeGreaterThan(10_000);
  });

  it("AUD-01: the audit log can't be updated or deleted through the app", async () => {
    await recordAudit({ actor: { type: "system", job: "test" }, action: "x.y", targetType: "t" });
    await expect(AuditEntryModel.updateOne({ action: "x.y" }, { $set: { action: "changed" } })).rejects.toThrow(/append-only/);
    await expect(AuditEntryModel.deleteMany({})).rejects.toThrow(/append-only/);
  });

  it("AUD-02 acceptance: a day's export matches the row count and isn't repeated", async () => {
    for (let i = 0; i < 5; i += 1) await recordAudit({ actor: { type: "system", job: "test" }, action: "day.entry", targetType: "t" });
    const today = new Date().toISOString().slice(0, 10);
    const first = await exportAuditDay(today, deps);
    expect(first).toMatchObject({ count: 5, verified: true, skipped: false });
    expect((await exportAuditDay(today, deps)).skipped).toBe(true);
  });

  it("reports count the funnel and registrations", async () => {
    await makeUser("student");
    await makeUser("mentor");
    const reports = await computeReports(new Date());
    expect(reports.registrations.total).toBe(2);
    expect(reports.funnel.students).toBe(1);
  });
});
