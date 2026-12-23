import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ClientFormModel, type ClientFormRecord } from "@/features/client-forms/server/client-form.model";
import {
  contentHashOf,
  downloadClientFormDefinition,
  getClientFormForViewer,
  listClientFormsForStaff,
  listGuardianClientForms,
  listOwnClientForms,
  signAsGuardianDefinition,
  signAsStaffDefinition,
  signAsStudentDefinition,
} from "@/features/client-forms/server/client-forms";
import { CLIENT_SERVICE_AGREEMENT_V1 } from "@/features/client-forms/templates";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
let stop: () => Promise<void>;

const drawn = { name: "Ayesha Khan", method: "drawn", strokes: [[[10, 10], [40, 60], [90, 30], [120, 80], [160, 40]]], agree: true };
const typed = (name: string) => ({ name, method: "typed", strokes: [], agree: true });

const adultValues = {
  firstName: "Ayesha",
  familyName: "Khan",
  dateOfBirth: "1999-01-01",
  nationality: "Pakistani",
  email: "ayesha@example.com",
  phone: "+92 300 0000000",
  residence: "Lahore, Pakistan",
};
const consentAnswers = { useData: true, shareData: true, updates: false, anonymousResults: false };

const consentForm = (overrides: Record<string, unknown> = {}) => ({ templateKey: "data-protection-consent", templateVersion: 1, values: adultValues, consents: consentAnswers, signature: drawn, ...overrides });
const agreement = (overrides: Record<string, unknown> = {}) => ({
  templateKey: "client-service-agreement",
  templateVersion: 2,
  values: { studentName: "Ayesha Khan", studentContact: "ayesha@example.com, +92 300 0000000" },
  choice: { key: "signature", detail: "Signature UK, 5 applications" },
  consents: { agree: true },
  signature: drawn,
  ...overrides,
});

describe("R100 client forms signed in the app", () => {
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  }, 300_000);
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2026-12-01T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("an adult's consent form is complete on their signature, with a stored PDF matching its hash", async () => {
    const student = await makeUser("student");
    const { formId, status } = expectOk(await runAs(signAsStudentDefinition, consentForm(), student, deps));
    expect(status).toBe("completed");
    const form = await ClientFormModel.findById(formId).lean<ClientFormRecord>();
    expect(form?.signatures).toHaveLength(1);
    expect(form?.signatures[0]).toMatchObject({ role: "student", name: "Ayesha Khan", method: "drawn", contentHash: form?.contentHash });
    expect(form?.consents).toEqual(consentAnswers);
    expect(form?.pdfSha256).toMatch(/^[0-9a-f]{64}$/);

    const file = expectOk(await runAs(downloadClientFormDefinition, { formId }, student, deps));
    expect(Buffer.from(file.bytes).subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(Buffer.from(file.bytes).toString("latin1")).toContain("Data Protection and Consent Form");
  });

  it("refuses to sign without the required boxes, required answers or a signature", async () => {
    const student = await makeUser("student");
    const missingConsent = await runAs(signAsStudentDefinition, consentForm({ consents: { ...consentAnswers, shareData: false } }), student, deps);
    expect(!missingConsent.ok && missingConsent.code).toBe("VALIDATION_FAILED");
    const missingName = await runAs(signAsStudentDefinition, consentForm({ values: { ...adultValues, familyName: "  " } }), student, deps);
    expect(!missingName.ok && missingName.code).toBe("VALIDATION_FAILED");
    const emptyPad = await runAs(signAsStudentDefinition, consentForm({ signature: { ...drawn, strokes: [] } }), student, deps);
    expect(!emptyPad.ok && emptyPad.code).toBe("VALIDATION_FAILED");
    const notAgreed = await runAs(signAsStudentDefinition, consentForm({ signature: { ...drawn, agree: false } }), student, deps);
    expect(!notAgreed.ok && notAgreed.code).toBe("VALIDATION_FAILED");
    const extraField = await runAs(signAsStudentDefinition, consentForm({ values: { ...adultValues, isAdmin: "yes" } }), student, deps);
    expect(!extraField.ok && extraField.code).toBe("VALIDATION_FAILED");
    expect(await ClientFormModel.countDocuments()).toBe(0);
  });

  it("is signed once: a second signature of the same form is refused", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(signAsStudentDefinition, consentForm(), student, deps));
    const again = await runAs(signAsStudentDefinition, consentForm({ signature: typed("Ayesha Khan") }), student, deps);
    expect(!again.ok && again.code).toBe("INVALID_STATE");
  });

  it("under 18: guardian details are required and the linked parent signs next", async () => {
    const teen = await makeUser("student", { dateOfBirth: "2010-05-05" });
    const parent = await makeUser("parent");
    const stranger = await makeUser("parent");
    await GuardianLinkModel.create([{ _id: crypto.randomUUID(), guardianId: parent.id, studentId: teen.id, status: "accepted", consentAt: time.clock.now(), policyVersion: "test", createdAt: time.clock.now(), updatedAt: time.clock.now() }]);

    const withoutGuardian = await runAs(signAsStudentDefinition, consentForm({ values: { ...adultValues, dateOfBirth: "2010-05-05" } }), teen, deps);
    expect(!withoutGuardian.ok && withoutGuardian.code).toBe("VALIDATION_FAILED");

    const values = { ...adultValues, dateOfBirth: "2010-05-05", guardianName: "Sana Khan", guardianRelationship: "Mother", guardianEmail: "sana@example.com", guardianPhone: "+92 300 1111111" };
    const { formId, status } = expectOk(await runAs(signAsStudentDefinition, consentForm({ values }), teen, deps));
    expect(status).toBe("awaiting_guardian");
    expect(await runAs(downloadClientFormDefinition, { formId }, teen, deps)).toMatchObject({ ok: false, code: "NOT_FOUND" });

    // A parent who isn't linked can't see or sign it (404, not 403).
    expect(await runAs(signAsGuardianDefinition, { formId, signature: typed("Someone Else") }, stranger, deps)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await getClientFormForViewer(stranger, formId)).toBeNull();

    const signed = expectOk(await runAs(signAsGuardianDefinition, { formId, signature: typed("Sana Khan") }, parent, deps));
    expect(signed.status).toBe("completed");
    expect((await getClientFormForViewer(parent, formId))?.signatures.map((s) => s.role)).toEqual(["student", "guardian"]);
    expectOk(await runAs(downloadClientFormDefinition, { formId }, parent, deps));
  });

  it("the agreement needs a programme and an Admission Architect countersignature", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    const noProgramme = await runAs(signAsStudentDefinition, agreement({ choice: null }), student, deps);
    expect(!noProgramme.ok && noProgramme.code).toBe("VALIDATION_FAILED");
    const noPackage = await runAs(signAsStudentDefinition, agreement({ choice: { key: "signature", detail: "" } }), student, deps);
    expect(!noPackage.ok && noPackage.code).toBe("VALIDATION_FAILED");

    const { formId, status } = expectOk(await runAs(signAsStudentDefinition, agreement(), student, deps));
    expect(status).toBe("awaiting_staff");

    // Students can't countersign; staff without a title can't either.
    expect(await runAs(signAsStaffDefinition, { formId, title: "Director", signature: typed("Ayesha Khan") }, student, deps)).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(await runAs(signAsStaffDefinition, { formId, title: " ", signature: typed("Haider Ali") }, admin, deps)).toMatchObject({ ok: false, code: "VALIDATION_FAILED" });

    const done = expectOk(await runAs(signAsStaffDefinition, { formId, title: "Admissions Director", signature: typed("Haider Ali") }, admin, deps));
    expect(done.status).toBe("completed");
    const again = await runAs(signAsStaffDefinition, { formId, title: "Admissions Director", signature: typed("Haider Ali") }, admin, deps);
    expect(!again.ok && again.code).toBe("INVALID_STATE");
    const form = await ClientFormModel.findById(formId).lean<ClientFormRecord>();
    expect(form?.signatures.find((s) => s.role === "staff")).toMatchObject({ name: "Haider Ali", title: "Admissions Director" });
  });

  it("refuses a countersignature if the stored answers were changed after the student signed", async () => {
    const student = await makeUser("student");
    const admin = await makeUser("admin");
    const { formId } = expectOk(await runAs(signAsStudentDefinition, agreement(), student, deps));
    await ClientFormModel.collection.updateOne({ _id: formId as never }, { $set: { "choice.key": "blueprint" } });
    const result = await runAs(signAsStaffDefinition, { formId, title: "Admissions Director", signature: typed("Haider Ali") }, admin, deps);
    expect(!result.ok && result.code).toBe("INVALID_STATE");
  });

  it("staff and parent lists load (2026-12-02: Admin > Client forms crashed on an unwrapped $ne)", async () => {
    const teen = await makeUser("student", { dateOfBirth: "2010-05-05" });
    const parent = await makeUser("parent");
    const adult = await makeUser("student");
    await GuardianLinkModel.create([{ _id: crypto.randomUUID(), guardianId: parent.id, studentId: teen.id, status: "accepted", consentAt: time.clock.now(), policyVersion: "test", createdAt: time.clock.now(), updatedAt: time.clock.now() }]);
    const values = { ...adultValues, dateOfBirth: "2010-05-05", guardianName: "Sana Khan", guardianRelationship: "Mother", guardianEmail: "sana@example.com", guardianPhone: "+92 300 1111111" };
    expectOk(await runAs(signAsStudentDefinition, consentForm({ values }), teen, deps));
    expectOk(await runAs(signAsStudentDefinition, agreement(), adult, deps));

    const staff = await listClientFormsForStaff();
    expect(staff.awaiting.map((f) => f.status)).toEqual(["awaiting_staff"]);
    expect(staff.recent.map((f) => f.status)).toEqual(["awaiting_guardian"]);
    expect(staff.recent[0]?.studentName).toBeTruthy();

    const forParent = await listGuardianClientForms(parent);
    expect(forParent).toHaveLength(1);
    expect(forParent[0]?.status).toBe("awaiting_guardian");
  });

  it("other students can't read or download someone else's form", async () => {
    const student = await makeUser("student");
    const other = await makeUser("student");
    const { formId } = expectOk(await runAs(signAsStudentDefinition, consentForm(), student, deps));
    expect(await getClientFormForViewer(other, formId)).toBeNull();
    expect(await runAs(downloadClientFormDefinition, { formId }, other, deps)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });

  describe("agreement version 2 (120 USD internships)", () => {
    /** An agreement signed by the student before version 2 existed. */
    async function signedOnV1(studentId: string, minor = false) {
      const answers = { minor, values: { studentName: "Ayesha Khan", studentContact: "ayesha@example.com", payerName: "", payerContact: "" }, choice: { key: "internships", detail: "Data Science" }, consents: { agree: true } };
      const contentHash = contentHashOf(CLIENT_SERVICE_AGREEMENT_V1, answers);
      const now = time.clock.now();
      const student = { role: "student" as const, userId: studentId, name: "Ayesha Khan", title: null, method: "typed" as const, strokes: [], signedAt: now, ip: null, userAgent: null, contentHash };
      const [form] = await ClientFormModel.create([
        { studentId, templateKey: "client-service-agreement", templateVersion: 1, ...answers, contentHash, status: minor ? "awaiting_guardian" : "awaiting_staff", signatures: [student], createdAt: now, updatedAt: now },
      ]);
      return { formId: form!._id, contentHash };
    }
    const pdfText = async (formId: string, user: Awaited<ReturnType<typeof makeUser>>) => {
      const file = expectOk(await runAs(downloadClientFormDefinition, { formId }, user, deps));
      return { filename: file.filename, text: Buffer.from(file.bytes).toString("latin1") };
    };

    it("a new student signs version 2, and the PDF shows 120 USD", async () => {
      const student = await makeUser("student");
      const admin = await makeUser("admin");
      const { formId } = expectOk(await runAs(signAsStudentDefinition, agreement({ choice: { key: "internships", detail: "Data Science" } }), student, deps));
      expect((await getClientFormForViewer(student, formId))?.templateVersion).toBe(2);
      expectOk(await runAs(signAsStaffDefinition, { formId, title: "Admissions Director", signature: typed("Haider Ali") }, admin, deps));
      const pdf = await pdfText(formId, student);
      expect(pdf.filename).toBe("client-service-agreement-v2.pdf");
      expect(pdf.text).toContain("Virtual Internships: 120 USD per course");
      expect(pdf.text).not.toContain("PKR 30,000");
    });

    it("a version 1 form still opens, takes the staff countersignature, keeps its fingerprint and downloads with its own price", async () => {
      const student = await makeUser("student");
      const admin = await makeUser("admin");
      const { formId, contentHash } = await signedOnV1(student.id);
      expect(await getClientFormForViewer(student, formId)).toMatchObject({ templateVersion: 1, status: "awaiting_staff", contentHash });
      expect((await listClientFormsForStaff()).awaiting.map((form) => form.title)).toEqual(["Client Service Agreement"]);

      expect(expectOk(await runAs(signAsStaffDefinition, { formId, title: "Admissions Director", signature: typed("Haider Ali") }, admin, deps)).status).toBe("completed");
      const form = await ClientFormModel.findById(formId).lean<ClientFormRecord>();
      expect(form).toMatchObject({ templateVersion: 1, contentHash });
      expect(form?.signatures.map((signature) => signature.contentHash)).toEqual([contentHash, contentHash]);
      const pdf = await pdfText(formId, student);
      expect(pdf.filename).toBe("client-service-agreement-v1.pdf");
      expect(pdf.text).toContain("Virtual Internships: PKR 30,000 / $110 per course");
      expect(pdf.text).not.toContain("120 USD");
    });

    it("a version 1 form still waiting for a parent can be signed by the parent, then by staff", async () => {
      const teen = await makeUser("student", { dateOfBirth: "2010-05-05" });
      const parent = await makeUser("parent");
      const admin = await makeUser("admin");
      const now = time.clock.now();
      await GuardianLinkModel.create([{ _id: crypto.randomUUID(), guardianId: parent.id, studentId: teen.id, status: "accepted", consentAt: now, policyVersion: "test", createdAt: now, updatedAt: now }]);
      const { formId } = await signedOnV1(teen.id, true);
      expect(expectOk(await runAs(signAsGuardianDefinition, { formId, signature: typed("Sana Khan") }, parent, deps)).status).toBe("awaiting_staff");
      expect(expectOk(await runAs(signAsStaffDefinition, { formId, title: "Admissions Director", signature: typed("Haider Ali") }, admin, deps)).status).toBe("completed");
    });

    it("a student who signed version 1 isn't asked again, and the server refuses a second agreement", async () => {
      const student = await makeUser("student");
      const { formId } = await signedOnV1(student.id);
      const listed = (await listOwnClientForms(student)).find((item) => item.templateKey === "client-service-agreement");
      expect(listed?.form).toEqual({ id: formId, status: "awaiting_staff" });
      const again = await runAs(signAsStudentDefinition, agreement(), student, deps);
      expect(!again.ok && again).toMatchObject({ code: "INVALID_STATE", message: "You've already signed this form." });
      expect(await ClientFormModel.countDocuments({ studentId: student.id })).toBe(1);
    });

    it("saves nothing when the signer was shown another version, or the page didn't say which", async () => {
      const student = await makeUser("student");
      for (const templateVersion of [1, 3, undefined]) {
        const result = await runAs(signAsStudentDefinition, agreement({ templateVersion }), student, deps);
        expect(!result.ok && result).toMatchObject({ code: "INVALID_STATE", message: expect.stringContaining("Refresh the page and read the new version") });
      }
      expect(await ClientFormModel.countDocuments()).toBe(0);
      expectOk(await runAs(signAsStudentDefinition, agreement(), student, deps));
    });
  });
});
