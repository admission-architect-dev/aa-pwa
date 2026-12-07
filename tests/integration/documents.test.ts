import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { BookingModel } from "@/features/bookings/server/booking.model";
import { approvedZipDefinition, downloadDocumentDefinition, getChecklist, getDownloadLinkDefinition, reviewDocumentDefinition, saveDocumentTypeDefinition, shareDocumentDefinition, uploadDocumentDefinition } from "@/features/document-vault/server/documents";
import { DocumentVersionModel } from "@/features/document-vault/server/document.model";
import { updateAcademicProfileDefinition } from "@/features/profiles/server/profile";
import { clearSettingsCache } from "@/features/settings/server/settings";
import { updateSettingDefinition } from "@/features/settings/server/settings";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { documentFileName } from "@/lib/files/documents";
import { readZip } from "@/lib/files/zip";
import { readFile } from "@/lib/storage/file-store";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];

const pdf = (text = "hello") => new Uint8Array(Buffer.from(`%PDF-1.7\n${text}\n%%EOF`, "latin1"));
const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0xff, 0xd9]);
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

async function upload(user: SessionUser, type: string, body: Uint8Array, slot = 1, name = "scanned 001.pdf") {
  return runAs(uploadDocumentDefinition, { type, slot, name, body }, user, deps);
}

async function download(user: SessionUser, versionId: string) {
  const link = await runAs(getDownloadLinkDefinition, { versionId }, user, deps);
  if (!link.ok) return link;
  const query = new URL(link.data.url, "http://x").searchParams;
  return runAs(downloadDocumentDefinition, { v: query.get("v"), e: query.get("e"), s: query.get("s") }, user, deps);
}

const academic = (countries: string[], level: string) => ({ currentLevel: null, institution: "", grade: null, targetLevel: level, targetCountries: countries, majors: [], intake: null, budget: null });

describe("DOC document vault", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    time.set("2026-12-01T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("QA #38: the vault is the student's: a parent's upload is refused", async () => {
    const parent = await makeUser("parent");
    expect(await upload(parent, "passport", pdf())).toMatchObject({ ok: false, status: 403 });
  });

  it("DOC-01 acceptance: the type comes from the content; an .exe renamed .pdf is rejected", async () => {
    const student = await makeUser("student", { name: "Ali Khan" });
    const renamed = expectOk(await upload(student, "passport", pdf(), 1, "photo.jpg"));
    const version = await DocumentVersionModel.findOne({ documentId: renamed.documentId }).lean();
    expect(version).toMatchObject({ extension: "pdf", mime: "application/pdf", originalName: "photo.jpg" });
    // The storage key is a random id, not the name.
    expect(version?.fileId).toMatch(/^[0-9a-f-]{36}$/);
    const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xff, 0xff]);
    expect(await upload(student, "passport", exe, 1, "passport.pdf")).toMatchObject({ ok: false, status: 400 });
    expect(await upload(student, "cv", jpeg())).toMatchObject({ ok: false, status: 400 }); // CV allows PDF/Word only
  });

  it("QA #5 / AUTH-08: a teen waiting for parent approval can't upload to the vault; nothing is stored", async () => {
    const teen = await makeUser("student", { status: "pending_guardian_consent", dateOfBirth: "2011-03-03" });
    expect(await upload(teen, "passport", pdf())).toMatchObject({ ok: false, status: 403, code: "CONSENT_REQUIRED" });
    expect(await DocumentVersionModel.countDocuments({ ownerId: teen.id })).toBe(0);
    expect(await mongoose.connection.collection("files.files").countDocuments({ "metadata.ownerId": teen.id })).toBe(0);
  });

  it("QA #5 / AUTH-08: once a parent approves, the same teen can upload", async () => {
    const teen = await makeUser("student", { status: "pending_guardian_consent", dateOfBirth: "2011-03-03" });
    await UserModel.updateOne({ _id: teen.id }, { $set: { status: "active" } });
    expectOk(await upload({ ...teen, status: "active" }, "passport", pdf()));
    expect(await DocumentVersionModel.countDocuments({ ownerId: teen.id })).toBe(1);
  });

  it("DOC-02 acceptance: the EICAR file is marked infected, never stored, and can't be downloaded", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    expect(await upload(student, "passport", new Uint8Array(Buffer.from(EICAR, "latin1")), 1, "eicar.pdf")).toMatchObject({ ok: false });
    const infected = await DocumentVersionModel.findOne({ ownerId: student.id }).lean();
    expect(infected).toMatchObject({ scanStatus: "infected", fileId: null, size: 0 });
    expect(await runAs(getDownloadLinkDefinition, { versionId: infected!._id }, student, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await mongoose.connection.collection("notifications").countDocuments({ userId: admin.id })).toBe(1);
    expect(await upload(student, "passport", pdf("x /JavaScript (app.alert(1))"))).toMatchObject({ ok: false });
  });

  it("DOC-03 acceptance: links work for 5 minutes, only for the same person; downloads are logged", async () => {
    const student = await makeUser("student");
    const { documentId } = expectOk(await upload(student, "cv", pdf()));
    const version = await DocumentVersionModel.findOne({ documentId }).lean();
    const link = expectOk(await runAs(getDownloadLinkDefinition, { versionId: version!._id }, student, deps));
    const query = new URL(link.url, "http://x").searchParams;
    const input = { v: query.get("v"), e: query.get("e"), s: query.get("s") };
    expectOk(await runAs(downloadDocumentDefinition, input, student, deps));
    // Someone else with the copied link.
    expect(await runAs(downloadDocumentDefinition, input, await makeUser("admin"), deps)).toMatchObject({ ok: false, status: 403 });
    time.advanceMinutes(6);
    expect(await runAs(downloadDocumentDefinition, input, student, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await mongoose.connection.collection("auditLog").countDocuments({ action: "documents.downloaded" })).toBe(1);
  });

  it("DOC-05 acceptance: uploading v2 keeps v1 downloadable", async () => {
    const student = await makeUser("student", { name: "Ali Khan" });
    expectOk(await upload(student, "bank-statement", pdf("one")));
    const second = expectOk(await upload(student, "bank-statement", pdf("two")));
    expect(second.version).toBe(2);
    const v1 = await DocumentVersionModel.findOne({ documentId: second.documentId, version: 1 }).lean();
    const file = expectOk(await download(student, v1!._id));
    expect(Buffer.from(file.bytes).toString("latin1")).toContain("one");
    expect(file.name).toBe("Bank Statement 1 - Ali Khan.pdf");
  });

  it("DOC-06 acceptance: going over the quota gives 413", async () => {
    const student = await makeUser("student");
    const superAdmin = await makeUser("super_admin");
    expectOk(await runAs(updateSettingDefinition, { key: "documents.quotaMb", value: 10 }, superAdmin, deps));
    const big = new Uint8Array(6 * 1024 * 1024);
    big.set(Buffer.from("%PDF-1.7\n", "latin1"));
    expectOk(await upload(student, "academic-documents", big, 1));
    expect(await upload(student, "academic-documents", big, 2)).toMatchObject({ ok: false, status: 413, code: "QUOTA_EXCEEDED" });
    expect((await getChecklist(student.id)).usedBytes).toBe(big.length);
  });

  it("DOC-07 acceptance: changing UK Masters to US Bachelors swaps CAS for I-20; admins add types without a release", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(updateAcademicProfileDefinition, { academic: academic(["GB"], "masters") }, student, deps));
    let keys = (await getChecklist(student.id)).items.map((item) => item.key);
    expect(keys).toContain("cas");
    expect(keys).not.toContain("i20");
    expectOk(await runAs(updateAcademicProfileDefinition, { academic: academic(["US"], "bachelors") }, student, deps));
    keys = (await getChecklist(student.id)).items.map((item) => item.key);
    expect(keys).toContain("i20");
    expect(keys).not.toContain("cas");

    const admin = await makeUser("admin");
    expectOk(await runAs(saveDocumentTypeDefinition, { key: "medical-form", title: "Medical Form", section: "Visa", sensitivity: "high", need: "required", destinations: ["US"], levels: [], stage: "Visa stage", allowed: ["pdf"], maxMb: 5, slots: 1, needsApproval: true, active: true }, admin, deps));
    expect((await getChecklist(student.id)).items.map((item) => item.key)).toContain("medical-form");
    expect(await runAs(saveDocumentTypeDefinition, { key: "x-type", title: "X type", section: "Visa", sensitivity: "high", need: "required", destinations: [], levels: [], stage: "", allowed: ["pdf"], maxMb: 5, slots: 1, needsApproval: true, active: true }, student, deps)).toMatchObject({ ok: false, status: 403 });
  });

  it("DOC-08 acceptance: an unassigned mentor gets 404 for a passport; the assigned one sees it once shared; views are logged", async () => {
    const student = await makeUser("student", { name: "Ali Khan" });
    const assigned = await makeUser("mentor");
    const stranger = await makeUser("mentor");
    await BookingModel.collection.insertOne({ _id: crypto.randomUUID() as never, mentorId: assigned.id, studentId: student.id, status: "completed" });
    const { documentId } = expectOk(await upload(student, "passport", pdf()));
    const versionId = (await DocumentVersionModel.findOne({ documentId }).lean())!._id;

    expect(await runAs(getDownloadLinkDefinition, { versionId }, assigned, deps)).toMatchObject({ ok: false, status: 404 });
    expectOk(await runAs(shareDocumentDefinition, { documentId, shared: true }, student, deps));
    expect(await runAs(getDownloadLinkDefinition, { versionId }, stranger, deps)).toMatchObject({ ok: false, status: 404 });
    const file = expectOk(await download(assigned, versionId));
    expect(file.name).toBe("Passport - Ali Khan.pdf");
    expect(await mongoose.connection.collection("auditLog").countDocuments({ action: "documents.downloaded", "actor.id": assigned.id })).toBe(1);

    expectOk(await runAs(reviewDocumentDefinition, { documentId, decision: "approved", note: "" }, assigned, deps));
    const zip = expectOk(await runAs(approvedZipDefinition, { studentId: student.id }, assigned, deps));
    expect(readZip(zip.bytes).map((entry) => entry.name)).toEqual(["Passport_-_Ali_Khan.pdf"]);
    expect(await runAs(approvedZipDefinition, { studentId: student.id }, stranger, deps)).toMatchObject({ ok: false, status: 404 });
  });

  it("DOC-09 acceptance: names come from the type and the student, with versions; storage has no names", async () => {
    expect(documentFileName({ typeTitle: "Passport", index: null, studentName: "Ali Khan", version: 1, extension: "jpg" })).toBe("Passport - Ali Khan.jpg");
    expect(documentFileName({ typeTitle: "Academic Recommendation", index: 2, studentName: "Ali Khan", version: 1, extension: "pdf" })).toBe("Academic Recommendation 2 - Ali Khan.pdf");
    expect(documentFileName({ typeTitle: "Bank Statement", index: null, studentName: "Ali Khan", version: 2, extension: "pdf" })).toBe("Bank Statement - Ali Khan - v2.pdf");
    expect(documentFileName({ typeTitle: "Passport", index: null, studentName: "../../etc/<script>", version: 1, extension: "pdf" })).toBe("Passport - etc script.pdf");
    const student = await makeUser("student", { name: "Ali Khan" });
    const { documentId } = expectOk(await upload(student, "passport", jpeg(), 1, "scanned 001.jpg"));
    const version = await DocumentVersionModel.findOne({ documentId }).lean();
    const stored = await mongoose.connection.collection("files.files").findOne({ _id: version!.fileId as never });
    expect(JSON.stringify(stored)).not.toContain("Ali");
    expect((await readFile(version!.fileId!))?.contentType).toBe("image/jpeg");
    expect((await getChecklist(student.id)).items.find((item) => item.key === "passport")?.slots[0]?.versions[0]?.name).toBe("Passport - Ali Khan.jpg");
  });
});
