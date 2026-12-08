import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { changeRoleDefinition, getUserForAdmin, resetTwoStepDefinition, searchUsers, setUserStatusDefinition } from "@/features/admin/server/admin-users";
import { computeReports, csvCell, exportAuditDay, exportCsvDefinition, listAudit } from "@/features/admin/server/reports";
import { recordAudit } from "@/lib/audit/record-audit";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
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

  it("searches safely: regex characters are treated as text", async () => {
    await makeUser("student", { name: "Ali Khan", email: "ali@example.com" });
    await makeUser("student", { name: "Sara", email: "sara@example.com" });
    expect((await searchUsers({ q: "ali" })).map((user) => user.name)).toEqual(["Ali Khan"]);
    expect(await searchUsers({ q: ".*" })).toEqual([]);
    expect((await searchUsers({ q: "", role: "student" })).length).toBe(2);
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
    expect((await getUserForAdmin(admin.id))?.hasTwoStep).toBe(false);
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
