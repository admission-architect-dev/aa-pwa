import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { NotificationModel } from "@/features/notifications/server/notification.model";
import { notify } from "@/features/notifications/server/notify";
import {
  buildExport,
  downloadExportDefinition,
  requestDeletionDefinition,
  requestExportDefinition,
  restoreAccountDefinition,
  runPrivacyJob,
} from "@/features/profiles/server/privacy";
import { DataExportModel } from "@/features/profiles/server/privacy.model";
import {
  addTestScoreDefinition,
  deleteTestScoreDefinition,
  getOwnProfile,
  getPhotoDefinition,
  recordMockScore,
  updateAcademicProfileDefinition,
  updatePersonalDetailsDefinition,
  uploadPhotoDefinition,
  verifyTestScoreDefinition,
} from "@/features/profiles/server/profile";
import { ProfileModel } from "@/features/profiles/server/profile.model";
import { hashPassword } from "@/lib/auth/password";
import { UserModel } from "@/lib/auth/user.model";
import { readZip } from "@/lib/files/zip";
import { putFile, readFile } from "@/lib/storage/file-store";
import { DAY_MS } from "@/lib/time/clock";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-11-24T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
let outbox: ReturnType<typeof testDeps>["outbox"];

const academic = {
  currentLevel: "bachelors",
  institution: "LUMS",
  grade: { system: "cgpa_4", score: 3.4 },
  targetLevel: "masters",
  targetCountries: ["GB", "CA"],
  majors: ["Data Science"],
  intake: { term: "fall", year: 2027 },
  budget: { currency: "PKR", min: 2_000_000, max: 5_000_000 },
};

describe("PROF profiles, data export and deletion", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    ({ deps, outbox } = testDeps(db.uri, time.clock));
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    outbox.length = 0;
    time.set("2026-11-24T09:00:00Z");
    const names = ["users", "profiles", "testScores", "dataExports", "accountDeletions", "notifications", "accounts", "sessions", "files.files", "files.chunks", "auditLog", "rateLimits"];
    for (const name of names) await mongoose.connection.collection(name).deleteMany({});
  });

  it("PROF-01: updates personal details; an invalid time zone is rejected", async () => {
    const student = await makeUser("student");
    const bad = await runAs(updatePersonalDetailsDefinition, { name: "Ayesha Khan", phone: "", countryCode: "pk", city: "Lahore", timeZone: "Mars/Olympus", language: "en" }, student, deps);
    expect(bad).toMatchObject({ ok: false, status: 400 });
    expectOk(await runAs(updatePersonalDetailsDefinition, { name: "Ayesha Khan", phone: "+92 300 1234567", countryCode: "pk", city: "Lahore", timeZone: "Asia/Karachi", language: "ur" }, student, deps));
    const profile = await getOwnProfile(student);
    expect(profile).toMatchObject({ name: "Ayesha Khan", phone: "+923001234567", countryCode: "PK", city: "Lahore", timeZone: "Asia/Karachi", language: "ur" });
  });

  it("PROF-02 acceptance: IELTS 9.5, GRE 345 and budget min > max are each rejected with a field error", async () => {
    const student = await makeUser("student");
    const ielts = await runAs(addTestScoreDefinition, { exam: "IELTS", component: "overall", score: 9.5, takenOn: null }, student, deps);
    expect(ielts).toMatchObject({ ok: false, status: 400 });
    const half = await runAs(addTestScoreDefinition, { exam: "IELTS", component: "overall", score: 7.3, takenOn: null }, student, deps);
    expect(half).toMatchObject({ ok: false });
    const gre = await runAs(addTestScoreDefinition, { exam: "GRE", component: "overall", score: 345, takenOn: null }, student, deps);
    expect(gre).toMatchObject({ ok: false, status: 400 });
    const budget = await runAs(updateAcademicProfileDefinition, { academic: { ...academic, budget: { currency: "PKR", min: 9, max: 1 } } }, student, deps);
    expect(budget).toMatchObject({ ok: false, status: 400 });
    const intake = await runAs(updateAcademicProfileDefinition, { academic: { ...academic, intake: { term: "fall", year: 2035 } } }, student, deps);
    expect(intake).toMatchObject({ ok: false });
    const gpa = await runAs(updateAcademicProfileDefinition, { academic: { ...academic, grade: { system: "cgpa_4", score: 4.5 } } }, student, deps);
    expect(gpa).toMatchObject({ ok: false });
    const majors = await runAs(updateAcademicProfileDefinition, { academic: { ...academic, majors: ["A1", "B1", "C1", "D1"] } }, student, deps);
    expect(majors).toMatchObject({ ok: false });

    expectOk(await runAs(updateAcademicProfileDefinition, { academic }, student, deps));
    expectOk(await runAs(addTestScoreDefinition, { exam: "IELTS", component: "overall", score: 7.5, takenOn: "2026-06-01" }, student, deps));
    const profile = await getOwnProfile(student);
    expect(profile.academic.budget).toEqual({ currency: "PKR", min: 2_000_000, max: 5_000_000 });
    expect((await ProfileModel.findById(student.id).lean())?.academic.budget).toEqual({ currency: "PKR", minMinor: 200_000_000, maxMinor: 500_000_000 });
  });

  it("PROF-03 acceptance: a student can't set source=verified; only an Admin verifies", async () => {
    const student = await makeUser("student");
    const sneaky = await runAs(addTestScoreDefinition, { exam: "IELTS", component: "overall", score: 7, takenOn: null, source: "verified" }, student, deps);
    expect(sneaky).toMatchObject({ ok: false, status: 400 });
    const { id } = expectOk(await runAs(addTestScoreDefinition, { exam: "IELTS", component: "overall", score: 7, takenOn: null }, student, deps));
    expect((await getOwnProfile(student)).testScores[0]?.source).toBe("self_reported");
    expect(await runAs(verifyTestScoreDefinition, { scoreId: id }, student, deps)).toMatchObject({ ok: false, status: 403 });
    const admin = await makeUser("admin");
    expectOk(await runAs(verifyTestScoreDefinition, { scoreId: id }, admin, deps));
    expect((await getOwnProfile(student)).testScores[0]?.source).toBe("verified");
    // Verified scores can't be removed by the student.
    expect(await runAs(deleteTestScoreDefinition, { scoreId: id }, student, deps)).toMatchObject({ ok: false, status: 404 });

    await recordMockScore(student.id, "IELTS", "reading", 6.5, time.clock.now());
    expect((await getOwnProfile(student)).testScores.find((score) => score.component === "reading")?.source).toBe("mock");
  });

  it("RBAC-02: someone else's score can't be deleted", async () => {
    const owner = await makeUser("student");
    const other = await makeUser("student");
    const { id } = expectOk(await runAs(addTestScoreDefinition, { exam: "SAT", component: "overall", score: 1400, takenOn: null }, owner, deps));
    expect(await runAs(deleteTestScoreDefinition, { scoreId: id }, other, deps)).toMatchObject({ ok: false, status: 404 });
    expectOk(await runAs(deleteTestScoreDefinition, { scoreId: id }, owner, deps));
  });

  it("PROF-04: completeness rises as fields are filled", async () => {
    const student = await makeUser("student");
    const start = (await getOwnProfile(student)).completeness;
    expect(start).toBe(0);
    const afterPersonal = expectOk(await runAs(updatePersonalDetailsDefinition, { name: "Ayesha Khan", phone: "+923001234567", countryCode: "PK", city: "Lahore", timeZone: "Asia/Karachi", language: "en" }, student, deps)).completeness;
    expect(afterPersonal).toBe(15);
    const afterAcademic = expectOk(await runAs(updateAcademicProfileDefinition, { academic }, student, deps)).completeness;
    expect(afterAcademic).toBe(90);
  });

  it("QA #5 / AUTH-08: a teen waiting for parent approval can't upload a profile photo", async () => {
    const teen = await makeUser("student", { status: "pending_guardian_consent", dateOfBirth: "2011-03-03" });
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x09, 0xff, 0xd9]);
    expect(await runAs(uploadPhotoDefinition, { body: jpeg }, teen, deps)).toMatchObject({ ok: false, status: 403, code: "CONSENT_REQUIRED" });
  });

  it("PROF-01: photo upload checks the real type and strips EXIF; only the owner can read it", async () => {
    const student = await makeUser("student");
    const svg = new TextEncoder().encode("<svg onload=alert(1)>");
    expect(await runAs(uploadPhotoDefinition, { body: svg }, student, deps)).toMatchObject({ ok: false, status: 400 });
    const exif = [...new TextEncoder().encode("Exif\0\0GPS-31.5N")];
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, exif.length + 2, ...exif, 0xff, 0xda, 0x00, 0x02, 0x09, 0xff, 0xd9]);
    expectOk(await runAs(uploadPhotoDefinition, { body: jpeg }, student, deps));
    const photo = expectOk(await runAs(getPhotoDefinition, {}, student, deps));
    expect(Buffer.from(photo.bytes).includes(Buffer.from("GPS"))).toBe(false);
    expect(photo.contentType).toBe("image/jpeg");
    const other = await makeUser("student");
    expect(await runAs(getPhotoDefinition, {}, other, deps)).toMatchObject({ ok: false, status: 404 });
  });

  it("PROF-05 acceptance: the export ZIP holds the person's data; one per 24 hours; owner and token only", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(updateAcademicProfileDefinition, { academic }, student, deps));
    await notify(student.id, "account.notice", { title: "Hello", message: "Welcome" }, deps);
    await putFile(new Uint8Array([0x25, 0x50, 0x44, 0x46]), { ownerId: student.id, kind: "document", contentType: "application/pdf" });

    expectOk(await runAs(requestExportDefinition, {}, student, deps));
    expect((await DataExportModel.findById(student.id).lean())?.status).toBe("ready");
    expect(await runAs(requestExportDefinition, {}, student, deps)).toMatchObject({ ok: false, status: 429 });

    const email = outbox.find((message) => message.subject === "Your data export is ready");
    const token = email?.text.match(/token=([\w-]+)/)?.[1] ?? "";
    expect(token.length).toBeGreaterThan(20);

    const other = await makeUser("student");
    expect(await runAs(downloadExportDefinition, { token }, other, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await runAs(downloadExportDefinition, { token: "x".repeat(43) }, student, deps)).toMatchObject({ ok: false, status: 404 });

    const file = expectOk(await runAs(downloadExportDefinition, { token }, student, deps));
    const names = readZip(file.bytes).map((entry) => entry.name);
    expect(names).toEqual(expect.arrayContaining(["README.txt", "account.json", "profile.json", "test-scores.json", "notifications.json", "files/document-1.pdf"]));
    const account = JSON.parse(new TextDecoder().decode(readZip(file.bytes).find((entry) => entry.name === "account.json")?.data));
    expect(account.email).toBe((await UserModel.findById(student.id).lean())?.email);

    // The link stops working after 24 hours, and the file is cleaned up.
    time.set(new Date(time.clock.now().getTime() + DAY_MS + 1000).toISOString());
    expect(await runAs(downloadExportDefinition, { token }, student, deps)).toMatchObject({ ok: false, status: 404 });
    expect((await runPrivacyJob(deps)).expired).toBe(1);
    // A new export is allowed after 24 hours.
    expectOk(await runAs(requestExportDefinition, {}, student, deps));
  });

  it("a crashed export build is retried by the job", async () => {
    const student = await makeUser("student");
    await DataExportModel.create([{ _id: student.id, status: "pending", requestedAt: time.clock.now(), attempts: 0 }]);
    expect((await runPrivacyJob(deps)).exports).toBe(1);
    expect(await buildExport(student.id, deps)).toBe(false);
  });

  it("AUTH-10 acceptance: deletion deactivates at once, then erases after 30 days; a password is required", async () => {
    const student = await makeUser("student");
    await mongoose.connection.collection("accounts").insertOne({ _id: "acc-1" as never, userId: student.id, providerId: "credential", password: await hashPassword("a long enough passphrase") });
    expectOk(await runAs(updateAcademicProfileDefinition, { academic }, student, deps));
    expectOk(await runAs(addTestScoreDefinition, { exam: "IELTS", component: "overall", score: 7, takenOn: null }, student, deps));
    const photo = await putFile(new Uint8Array([1, 2, 3]), { ownerId: student.id, kind: "document", contentType: "application/pdf" });
    await notify(student.id, "account.notice", { title: "T", message: "M" }, deps);

    expect(await runAs(requestDeletionDefinition, { confirm: "DELETE" }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(requestDeletionDefinition, { confirm: "DELETE", currentPassword: "wrong password!!" }, student, deps)).toMatchObject({ ok: false });
    expect(await runAs(requestDeletionDefinition, { confirm: "yes", currentPassword: "a long enough passphrase" }, student, deps)).toMatchObject({ ok: false });
    expectOk(await runAs(requestDeletionDefinition, { confirm: "DELETE", currentPassword: "a long enough passphrase" }, student, deps));

    // Login is refused from now on (deactivated isn't a signed-in status).
    expect((await UserModel.findById(student.id).lean())?.status).toBe("deactivated");
    expect(outbox.some((message) => message.subject === "Your account will be deleted")).toBe(true);

    // Not erased before the grace period ends.
    time.set(new Date(time.clock.now().getTime() + 29 * DAY_MS).toISOString());
    expect((await runPrivacyJob(deps)).erased).toBe(0);
    time.set(new Date(time.clock.now().getTime() + 2 * DAY_MS).toISOString());
    expect((await runPrivacyJob(deps)).erased).toBe(1);

    const user = await UserModel.findById(student.id).lean();
    expect(user).toMatchObject({ name: "Deleted user", dateOfBirth: null, status: "deactivated" });
    expect(user?.email).toMatch(/deleted\.invalid$/);
    expect(await ProfileModel.countDocuments({ _id: student.id })).toBe(0);
    expect(await mongoose.connection.collection("testScores").countDocuments({ userId: student.id })).toBe(0);
    expect(await NotificationModel.countDocuments({ userId: student.id })).toBe(0);
    expect(await mongoose.connection.collection("accounts").countDocuments({ userId: student.id })).toBe(0);
    expect(await readFile(photo)).toBeNull();
    // Running again does nothing more.
    expect((await runPrivacyJob(deps)).erased).toBe(0);
  });

  it("an Admin can restore an account inside the grace period", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(requestDeletionDefinition, { confirm: "DELETE" }, student, deps));
    const admin = await makeUser("admin");
    expect(await runAs(restoreAccountDefinition, { userId: student.id }, student, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(restoreAccountDefinition, { userId: student.id }, admin, deps));
    expect((await UserModel.findById(student.id).lean())?.status).toBe("active");
    time.set(new Date(time.clock.now().getTime() + 40 * DAY_MS).toISOString());
    expect((await runPrivacyJob(deps)).erased).toBe(0);
  });
});
