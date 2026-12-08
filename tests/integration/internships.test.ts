import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { uploadDocumentDefinition } from "@/features/document-vault/server/documents";
import { issueCertificateDefinition, revokeCertificateDefinition, verifyCertificateDefinition } from "@/features/internships/server/certificates";
import { recordCheckInDefinition, reviewSubmissionDefinition, submitEvaluationDefinition, submitWorkDefinition } from "@/features/internships/server/delivery";
import { downloadSubmissionFileDefinition, submissionFileLinkDefinition } from "@/features/internships/server/submission-files";
import { acceptOfferDefinition, applyDefinition, listApplicants, moveApplicationDefinition } from "@/features/internships/server/intern-applications";
import { runInternshipsJob } from "@/features/internships/server/internship-jobs";
import { EnrolmentModel, InternApplicationModel, PartnerOrgModel, type PartnerOrgRecord, ProgrammeModel, SubmissionModel } from "@/features/internships/server/internship.model";
import { minorMessages, postMessageDefinition, rateProgrammeDefinition, reportMessageDefinition } from "@/features/internships/server/messages";
import {
  acceptSafeguardingDefinition,
  addPartnerMemberDefinition,
  browseProgrammes,
  getPublicProgramme,
  listOrgSupervisors,
  programmeInput,
  publishProgrammeDefinition,
  registerPartnerDefinition,
  reviewPartnerDefinition,
  saveProgrammeDefinition,
} from "@/features/internships/server/programmes";
import { sandboxWebhook } from "@/features/payments/server/gateways";
import { OrderModel } from "@/features/payments/server/payment.model";
import { handleWebhook } from "@/features/payments/server/webhook";
import { ProfileModel } from "@/features/profiles/server/profile.model";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { createZip } from "@/lib/files/zip";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
let manager: SessionUser;

const programme = (extra: Record<string, unknown> = {}) => ({
  title: "Marketing analytics sprint",
  field: "marketing",
  description: "Work with a real brand team on campaign analysis and reporting for four weeks.",
  outcomes: ["Build a campaign dashboard"],
  eligibility: { minAge: 16 },
  weeklyHours: 6,
  durationWeeks: 4,
  seats: 10,
  startDate: "2027-01-04",
  deadline: "2026-12-20",
  milestones: [
    {
      key: "m1",
      title: "Week 1",
      week: 1,
      tasks: [
        { key: "t1", title: "Audit the brand", dueDate: "2027-01-10", deliverable: "link" },
        { key: "t2", title: "Write the plan", dueDate: "2027-01-17", deliverable: "text" },
      ],
    },
  ],
  ...extra,
});

async function approvedPartner(name = "Acme", website = "https://acme.com", email = "hr@acme.com") {
  const partner = await makeUser("partner");
  const { orgId } = expectOk(await runAs(registerPartnerDefinition, { legalName: name, website, registrationNumber: "REG-1", country: "PK", contactName: "Hira", contactEmail: email, acceptAgreement: true }, partner, deps));
  expectOk(await runAs(reviewPartnerDefinition, { orgId, action: "approve" }, manager, deps));
  return { partner, orgId };
}

async function publishedProgramme(partner: SessionUser, extra: Record<string, unknown> = {}) {
  const { programmeId } = expectOk(await runAs(saveProgrammeDefinition, programme(extra), partner, deps));
  expectOk(await runAs(publishProgrammeDefinition, { programmeId }, manager, deps));
  return programmeId;
}

async function student(extra: { dateOfBirth?: string; name?: string } = {}) {
  const user = await makeUser("student", extra);
  const now = new Date();
  await ProfileModel.create({ _id: user.id, phone: "+923001234567", language: "en", academic: { targetCountries: [], majors: [] }, createdAt: now, updatedAt: now });
  return user;
}

const statement = "I want to learn how real marketing teams measure campaigns, and I have built small dashboards before.";

async function enrolled(programmeId: string, partner: SessionUser, extra: { dateOfBirth?: string } = {}) {
  const intern = await student(extra);
  const { applicationId } = expectOk(await runAs(applyDefinition, { programmeId, statement }, intern, deps));
  expectOk(await runAs(moveApplicationDefinition, { applicationId, action: "offer" }, partner, deps));
  expect(expectOk(await runAs(acceptOfferDefinition, { applicationId }, intern, deps)).status).toBe("enrolled");
  return { intern, enrolmentId: applicationId };
}

describe("VINT virtual internships", () => {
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
    manager = await makeUser("admin");
  });

  it("QA #40: the dashboard list shows current supervisors with role and safeguarding; never another organisation's", async () => {
    const { partner: lead, orgId } = await approvedPartner();
    const supervisor = await makeUser("partner", { name: "Omar Ali", email: "omar@acme.com" });
    const leaver = await makeUser("partner", { name: "Former Supervisor", email: "former@acme.com" });
    for (const email of ["omar@acme.com", "former@acme.com"]) expectOk(await runAs(addPartnerMemberDefinition, { orgId, email }, lead, deps));
    const leadName = (await UserModel.findById(lead.id, { name: 1 }).lean())!.name;
    expectOk(await runAs(acceptSafeguardingDefinition, {}, supervisor, deps));
    await UserModel.updateOne({ _id: leaver.id }, { $set: { status: "suspended" } });
    const org = await PartnerOrgModel.findById(orgId).lean<PartnerOrgRecord>();
    expect(await listOrgSupervisors(org!)).toEqual([
      { id: lead.id, name: leadName, role: "lead", safeguarded: false },
      { id: supervisor.id, name: "Omar Ali", role: "supervisor", safeguarded: true },
    ]);

    const { orgId: otherId } = await approvedPartner("Beta", "https://beta.com", "hr@beta.com");
    const other = await listOrgSupervisors((await PartnerOrgModel.findById(otherId).lean<PartnerOrgRecord>())!);
    expect(other).toHaveLength(1);
    expect(other.map((member) => member.id)).not.toContain(supervisor.id);
    expect(other.map((member) => member.id)).not.toContain(lead.id);
  });

  it("VINT-01 acceptance: an unapproved partner can't publish (403); an override without a reason is 422", async () => {
    const partner = await makeUser("partner");
    const { orgId } = expectOk(await runAs(registerPartnerDefinition, { legalName: "Gmail Co", website: "https://gmailco.com", registrationNumber: "REG-2", country: "PK", contactName: "Ali", contactEmail: "ali@gmail.com", acceptAgreement: true }, partner, deps));
    const { programmeId } = expectOk(await runAs(saveProgrammeDefinition, programme(), partner, deps));
    expect(await runAs(publishProgrammeDefinition, { programmeId }, partner, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await runAs(publishProgrammeDefinition, { programmeId }, manager, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await runAs(reviewPartnerDefinition, { orgId, action: "approve" }, manager, deps)).toMatchObject({ ok: false, status: 422 });
    expect(await runAs(reviewPartnerDefinition, { orgId, action: "approve", overrideDomain: true }, manager, deps)).toMatchObject({ ok: false, status: 422 });
    expectOk(await runAs(reviewPartnerDefinition, { orgId, action: "approve", overrideDomain: true, reason: "Video call confirmed the founder runs it." }, manager, deps));
    expectOk(await runAs(publishProgrammeDefinition, { programmeId }, manager, deps));
    expect(await runAs(reviewPartnerDefinition, { orgId, action: "approve" }, partner, deps)).toMatchObject({ ok: false, status: 403 });
  });

  it("VINT-02 acceptance: each broken rule is rejected with its field code", () => {
    const codes = (extra: Record<string, unknown>) => {
      const result = programmeInput.safeParse(programme(extra));
      return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join(".")}:${(issue as { params?: { code?: string } }).params?.code ?? issue.code}`);
    };
    expect(codes({ durationWeeks: 1 })).toEqual(["durationWeeks:duration_out_of_range"]);
    expect(codes({ durationWeeks: 27 })).toEqual(["durationWeeks:duration_out_of_range"]);
    expect(codes({ weeklyHours: 21 })).toEqual(["weeklyHours:hours_out_of_range"]);
    expect(codes({ seats: 0 })).toEqual(["seats:seats_out_of_range"]);
    expect(codes({ seats: 501 })).toEqual(["seats:seats_out_of_range"]);
    expect(codes({ deadline: "2027-01-04" })).toEqual(["deadline:deadline_after_start"]);
    expect(codes({ outcomes: [] })).toEqual(["outcomes:outcomes_required"]);
    expect(codes({ milestones: [{ key: "m1", title: "Empty", week: 1, tasks: [] }] })).toEqual(["milestones:milestone_task_required"]);
    expect(codes({})).toEqual([]);
  });

  it("VINT-03 acceptance: with 1 seat left, 5 simultaneous acceptances give exactly 1 place; the rest are waitlisted", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner, { seats: 1 });
    const offers: { user: SessionUser; applicationId: string }[] = [];
    for (let index = 0; index < 5; index += 1) {
      const intern = await student();
      const { applicationId } = expectOk(await runAs(applyDefinition, { programmeId, statement }, intern, deps));
      expectOk(await runAs(moveApplicationDefinition, { applicationId, action: "offer" }, partner, deps));
      offers.push({ user: intern, applicationId });
    }
    const results = await Promise.all(offers.map(({ user, applicationId }) => runAs(acceptOfferDefinition, { applicationId }, user, deps)));
    const statuses = results.map((result) => expectOk(result).status).sort();
    expect(statuses).toEqual(["enrolled", "waitlisted", "waitlisted", "waitlisted", "waitlisted"]);
    expect((await ProgrammeModel.findById(programmeId).lean())?.seatsTaken).toBe(1);
    expect(await EnrolmentModel.countDocuments({ programmeId })).toBe(1);
  });

  it("VINT-03: one application per student per programme", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    const intern = await student();
    expectOk(await runAs(applyDefinition, { programmeId, statement }, intern, deps));
    expect(await runAs(applyDefinition, { programmeId, statement }, intern, deps)).toMatchObject({ ok: false, status: 409 });
  });

  it("VINT-04 acceptance: partner A can't see or act on partner B's applicant (404); contact details only from the offer", async () => {
    const a = await approvedPartner("Acme", "https://acme.com", "hr@acme.com");
    const b = await approvedPartner("Beta", "https://beta.org", "team@beta.org");
    const programmeId = await publishedProgramme(b.partner);
    const intern = await student();
    const { applicationId } = expectOk(await runAs(applyDefinition, { programmeId, statement }, intern, deps));
    expect(await runAs(moveApplicationDefinition, { applicationId, action: "shortlist" }, a.partner, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await listApplicants(a.partner, programmeId, time.clock.now())).toBeNull();
    expect((await listApplicants(b.partner, programmeId, time.clock.now()))?.[0]).toMatchObject({ email: null, phone: null });
    expectOk(await runAs(moveApplicationDefinition, { applicationId, action: "offer" }, b.partner, deps));
    expect((await listApplicants(b.partner, programmeId, time.clock.now()))?.[0]?.email).toContain("@");
  });

  it("paid programme: the seat is confirmed only after the payment webhook", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner, { fee: { amountMinor: 500_000, currency: "PKR" } });
    const intern = await student();
    const { applicationId } = expectOk(await runAs(applyDefinition, { programmeId, statement }, intern, deps));
    expectOk(await runAs(moveApplicationDefinition, { applicationId, action: "offer" }, partner, deps));
    expect(expectOk(await runAs(acceptOfferDefinition, { applicationId }, intern, deps)).status).toBe("accepted");
    expect(await EnrolmentModel.countDocuments({})).toBe(0);
    const application = await InternApplicationModel.findById(applicationId).lean();
    const order = await OrderModel.findById(application!.orderId).lean();
    expect(order).toMatchObject({ totalMinor: 500_000, status: "pending" });
    const { rawBody, headers } = sandboxWebhook({ type: "payment.succeeded", orderId: order!._id, amountMinor: order!.totalMinor, currency: order!.currency }, deps.env);
    await handleWebhook("sandbox", rawBody, headers, deps);
    expect((await InternApplicationModel.findById(applicationId).lean())?.status).toBe("enrolled");
    expect(await EnrolmentModel.countDocuments({ _id: applicationId })).toBe(1);
  });

  it("QA #28 / VINT-11: a partner must accept the safeguarding code before inviting or offering an under-18", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    const minor = await student({ dateOfBirth: "2010-03-01" });
    const adult = await student({ dateOfBirth: "2000-03-01" });
    const minorApp = expectOk(await runAs(applyDefinition, { programmeId, statement }, minor, deps)).applicationId;
    const adultApp = expectOk(await runAs(applyDefinition, { programmeId, statement }, adult, deps)).applicationId;

    for (const action of ["interview", "offer"] as const) {
      expect(await runAs(moveApplicationDefinition, { applicationId: minorApp, action }, partner, deps)).toMatchObject({ ok: false, status: 403, message: "Accept the safeguarding code before inviting or offering applicants under 18." });
    }
    // Adults need no code; shortlisting a minor isn't contact, so it stays open.
    expectOk(await runAs(moveApplicationDefinition, { applicationId: adultApp, action: "offer" }, partner, deps));
    expectOk(await runAs(moveApplicationDefinition, { applicationId: minorApp, action: "shortlist" }, partner, deps));

    expectOk(await runAs(acceptSafeguardingDefinition, {}, partner, deps));
    expectOk(await runAs(moveApplicationDefinition, { applicationId: minorApp, action: "interview" }, partner, deps));
    expectOk(await runAs(moveApplicationDefinition, { applicationId: minorApp, action: "offer" }, partner, deps));

    // The programme manager (Admission Architect staff) isn't a partner supervisor and isn't blocked.
    const other = await student({ dateOfBirth: "2010-05-05" });
    const otherApp = expectOk(await runAs(applyDefinition, { programmeId, statement }, other, deps)).applicationId;
    expectOk(await runAs(moveApplicationDefinition, { applicationId: otherApp, action: "offer" }, manager, deps));
  });

  it("offers expire after the window, and applying needs a phone number and the minimum age", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    const noPhone = await makeUser("student");
    expect(await runAs(applyDefinition, { programmeId, statement }, noPhone, deps)).toMatchObject({ ok: false, status: 422 });
    const young = await student({ dateOfBirth: "2012-01-01" });
    expect(await runAs(applyDefinition, { programmeId, statement }, young, deps)).toMatchObject({ ok: false, status: 409 });
    const intern = await student();
    const { applicationId } = expectOk(await runAs(applyDefinition, { programmeId, statement }, intern, deps));
    expectOk(await runAs(moveApplicationDefinition, { applicationId, action: "offer" }, partner, deps));
    time.set("2026-12-04T10:00:00Z");
    expect((await runInternshipsJob(deps)).expired).toBe(1);
    expect(await runAs(acceptOfferDefinition, { applicationId }, intern, deps)).toMatchObject({ ok: false, status: 409 });
  });

  it("VINT-05 acceptance: a macro-enabled Word file is rejected; late work is accepted but marked late", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner, { milestones: [{ key: "m1", title: "Week 1", week: 1, tasks: [{ key: "f1", title: "Upload the deck", dueDate: "2027-01-10", deliverable: "file" }, { key: "t1", title: "Link", dueDate: "2027-01-10", deliverable: "link" }] }] });
    const { intern, enrolmentId } = await enrolled(programmeId, partner);
    const docm = createZip([{ name: "word/document.xml", data: new Uint8Array([60, 120, 62]) }, { name: "word/vbaProject.bin", data: new Uint8Array([1, 2, 3]) }]);
    expect(await runAs(uploadDocumentDefinition, { type: "internship-submission", slot: 1, name: "deck.docm", body: docm }, intern, deps)).toMatchObject({ ok: false });
    const { documentId } = await mongoose.connection.collection("documents").findOne({ ownerId: intern.id }).then((doc) => ({ documentId: doc?._id as unknown as string }));
    expect(await runAs(submitWorkDefinition, { enrolmentId, taskKey: "f1", kind: "file", documentId }, intern, deps)).toMatchObject({ ok: false });
    expect(await runAs(submitWorkDefinition, { enrolmentId, taskKey: "t1", kind: "link", url: "http://insecure.example" }, intern, deps)).toMatchObject({ ok: false, status: 400 });
    time.set("2027-01-11T09:00:00Z");
    expect(expectOk(await runAs(submitWorkDefinition, { enrolmentId, taskKey: "t1", kind: "link", url: "https://drive.example.com/deck" }, intern, deps)).late).toBe(true);
    expect((await SubmissionModel.findOne({ enrolmentId, taskKey: "t1" }).lean())?.late).toBe(true);
  });

  it("VINT-05, R83, QA bug #19: the partner opens a submitted file through a 5-minute link for that submission only", async () => {
    const fileTask = { milestones: [{ key: "m1", title: "Week 1", week: 1, tasks: [{ key: "f1", title: "Upload the deck", dueDate: "2027-01-10", deliverable: "file" }] }] };
    const a = await approvedPartner("Acme", "https://acme.com", "hr@acme.com");
    const b = await approvedPartner("Beta", "https://beta.org", "team@beta.org");
    const programmeId = await publishedProgramme(a.partner, fileTask);
    const { intern, enrolmentId } = await enrolled(programmeId, a.partner);
    const pdf = (text: string) => new Uint8Array(Buffer.from(`%PDF-1.7
${text}
%%EOF`, "latin1"));
    const { documentId } = expectOk(await runAs(uploadDocumentDefinition, { type: "internship-submission", slot: 1, name: "deck.pdf", body: pdf("first deck") }, intern, deps));
    expectOk(await runAs(submitWorkDefinition, { enrolmentId, taskKey: "f1", kind: "file", documentId }, intern, deps));
    const submission = await SubmissionModel.findOne({ enrolmentId, taskKey: "f1" }).lean();
    const submissionId = submission!._id;
    // A later upload to the same vault slot doesn't change what was submitted.
    time.set("2026-12-01T10:00:00Z");
    expectOk(await runAs(uploadDocumentDefinition, { type: "internship-submission", slot: 1, name: "deck.pdf", body: pdf("private later version") }, intern, deps));

    const params = (url: string) => Object.fromEntries(new URL(url, "https://app.test").searchParams);
    expect(await runAs(submissionFileLinkDefinition, { submissionId }, b.partner, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await runAs(submissionFileLinkDefinition, { submissionId }, await student(), deps)).toMatchObject({ ok: false, status: 404 });
    const { url } = expectOk(await runAs(submissionFileLinkDefinition, { submissionId }, a.partner, deps));
    expect(url).toMatch(/^\/api\/v1\/internships\/submission-file\?/);
    const query = params(url);
    const file = expectOk(await runAs(downloadSubmissionFileDefinition, query, a.partner, deps));
    expect(Buffer.from(file.bytes).toString("latin1")).toContain("first deck");
    expect(file.mime).toBe("application/pdf");
    expect(await mongoose.connection.collection("auditLog").countDocuments({ action: "internships.submission_file_downloaded" })).toBe(1);

    // Only the same person, only that submission, and only for 5 minutes.
    expect(await runAs(downloadSubmissionFileDefinition, query, b.partner, deps)).toMatchObject({ ok: false, status: 403 });
    expect(await runAs(downloadSubmissionFileDefinition, { ...query, sub: crypto.randomUUID() }, a.partner, deps)).toMatchObject({ ok: false, status: 403 });
    time.set("2026-12-01T10:05:01Z");
    expect(await runAs(downloadSubmissionFileDefinition, query, a.partner, deps)).toMatchObject({ ok: false, status: 403 });
  });

  it("revisions are limited to 2", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    const { intern, enrolmentId } = await enrolled(programmeId, partner);
    expectOk(await runAs(submitWorkDefinition, { enrolmentId, taskKey: "t2", kind: "text", text: "First draft" }, intern, deps));
    for (let round = 0; round < 2; round += 1) {
      const submission = await SubmissionModel.findOne({ enrolmentId, taskKey: "t2" }).lean();
      expectOk(await runAs(reviewSubmissionDefinition, { submissionId: submission!._id, decision: "revision_requested", feedback: "Add numbers" }, partner, deps));
      expectOk(await runAs(submitWorkDefinition, { enrolmentId, taskKey: "t2", kind: "text", text: `Draft ${round + 2}` }, intern, deps));
    }
    const submission = await SubmissionModel.findOne({ enrolmentId, taskKey: "t2" }).lean();
    expect(submission).toMatchObject({ revisions: 2, status: "resubmitted" });
    expect(await runAs(reviewSubmissionDefinition, { submissionId: submission!._id, decision: "revision_requested", feedback: "Again" }, partner, deps)).toMatchObject({ ok: false, status: 422 });
    expect(await runAs(reviewSubmissionDefinition, { submissionId: submission!._id, decision: "accepted", feedback: "Good" }, intern, deps)).toMatchObject({ ok: false, status: 404 });
  });

  it("VINT-07/08 acceptance: no certificate until eligible and evaluated (409); verify shows valid, then revoked; unknown ids are not found", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    const { intern, enrolmentId } = await enrolled(programmeId, partner);
    expect(await runAs(issueCertificateDefinition, { enrolmentId }, partner, deps)).toMatchObject({ ok: false, status: 409, code: "NOT_ELIGIBLE" });
    expectOk(await runAs(submitWorkDefinition, { enrolmentId, taskKey: "t1", kind: "link", url: "https://example.com/a" }, intern, deps));
    expectOk(await runAs(submitWorkDefinition, { enrolmentId, taskKey: "t2", kind: "text", text: "My plan" }, intern, deps));
    for (const submission of await SubmissionModel.find({ enrolmentId }).lean()) expectOk(await runAs(reviewSubmissionDefinition, { submissionId: submission._id, decision: "accepted", score: 90, feedback: "Great" }, partner, deps));
    expectOk(await runAs(recordCheckInDefinition, { programmeId, title: "Kick-off", at: "2027-01-05T10:00:00Z", present: [intern.id] }, partner, deps));
    expect(await runAs(issueCertificateDefinition, { enrolmentId }, partner, deps)).toMatchObject({ ok: false, status: 409 });
    expect(await runAs(issueCertificateDefinition, { enrolmentId, override: true, reason: "Because I say so" }, manager, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(submitEvaluationDefinition, { enrolmentId, skills: [{ skill: "Analysis", rating: 5 }], comments: "Careful, clear work every week." }, partner, deps));
    // QA bug #18: the programme (4 Jan to 31 Jan 2027) hasn't ended, so no certificate yet, not even with a Super Admin override.
    expect(await runAs(issueCertificateDefinition, { enrolmentId }, partner, deps)).toMatchObject({ ok: false, status: 409, code: "NOT_ELIGIBLE" });
    expect(await runAs(issueCertificateDefinition, { enrolmentId, override: true, reason: "Finished all the work early" }, await makeUser("super_admin"), deps)).toMatchObject({ ok: false, status: 409, code: "NOT_ELIGIBLE" });
    time.set("2027-01-31T17:00:00Z"); // 31 Jan, 10pm in Pakistan: the last day, still not over
    expect(await runAs(issueCertificateDefinition, { enrolmentId }, partner, deps)).toMatchObject({ ok: false, status: 409, code: "NOT_ELIGIBLE" });
    time.set("2027-01-31T19:30:00Z"); // 1 Feb, 00:30 in Pakistan
    const { code, certificateId } = expectOk(await runAs(issueCertificateDefinition, { enrolmentId }, partner, deps));
    expect(code).toMatch(/^[A-Z2-7]{26}$/);
    expect((await mongoose.connection.collection("certificates").findOne({}))?.codeHash).not.toContain(code);
    expect(expectOk(await runAs(verifyCertificateDefinition, { code }, null, deps))).toMatchObject({ status: "valid", programme: "Marketing analytics sprint", partner: "Acme", hours: 24 });
    expect(await runAs(revokeCertificateDefinition, { certificateId, reason: "Plagiarised work found" }, manager, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(revokeCertificateDefinition, { certificateId, reason: "Plagiarised work found" }, await makeUser("super_admin"), deps));
    expect(expectOk(await runAs(verifyCertificateDefinition, { code }, null, deps)).status).toBe("revoked");
    expect(await runAs(verifyCertificateDefinition, { code: "A".repeat(26) }, null, deps)).toMatchObject({ ok: false, status: 404 });
    expect((await EnrolmentModel.findById(enrolmentId).lean())?.status).toBe("completed");
  });

  it("VINT-09 acceptance: two missed deadlines raise one at-risk alert", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    const { intern } = await enrolled(programmeId, partner);
    time.set("2027-01-18T09:00:00Z");
    expect((await runInternshipsJob(deps)).atRisk).toBe(1);
    expect((await runInternshipsJob(deps)).atRisk).toBe(0);
    expect(await mongoose.connection.collection("notifications").countDocuments({ userId: intern.id, type: "internship.update" })).toBeGreaterThan(0);
  });

  it("VINT-10 acceptance: a programme with 4 ratings shows no public rating", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    for (let index = 0; index < 4; index += 1) {
      const { intern, enrolmentId } = await enrolled(programmeId, partner);
      await EnrolmentModel.updateOne({ _id: enrolmentId }, { $set: { status: "completed" } });
      expectOk(await runAs(rateProgrammeDefinition, { enrolmentId, programmeStars: 5, supervisorStars: 4 }, intern, deps));
    }
    expect((await getPublicProgramme(programmeId))?.rating).toBeNull();
    const { intern, enrolmentId } = await enrolled(programmeId, partner);
    await EnrolmentModel.updateOne({ _id: enrolmentId }, { $set: { status: "completed" } });
    expectOk(await runAs(rateProgrammeDefinition, { enrolmentId, programmeStars: 3, supervisorStars: 4 }, intern, deps));
    expect((await getPublicProgramme(programmeId))?.rating).toBe(4.6);
    expect((await browseProgrammes({}, time.clock.now()))[0]).not.toHaveProperty("supervisorIds");
  });

  it("VINT-11 acceptance: a supervisor's message to a minor is in the manager's audit view; safeguarding and no contact details are enforced", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    // The programme manager makes the offer: a partner can't offer an under-18 before the code (QA #28).
    const { enrolmentId } = await enrolled(programmeId, manager, { dateOfBirth: "2010-03-01" });
    const message = { programmeId, threadKey: enrolmentId, text: "Welcome! Your first task is ready." };
    expect(await runAs(postMessageDefinition, message, partner, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(acceptSafeguardingDefinition, {}, partner, deps));
    expect(await runAs(postMessageDefinition, { ...message, text: "WhatsApp me on +92 300 1234567" }, partner, deps)).toMatchObject({ ok: false, status: 422 });
    expectOk(await runAs(postMessageDefinition, message, partner, deps));
    expect((await minorMessages()).map((row) => row.text)).toEqual(["Welcome! Your first task is ready."]);
  });

  it("VINT-11, QA bug #28: after an offer, an under-18 applicant's email and phone stay hidden and they're labelled", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    const minor = { ...(await student({ dateOfBirth: "2010-03-01", name: "Young Intern" })), name: "Young Intern" };
    const adult = { ...(await student({ dateOfBirth: "2000-03-01", name: "Adult Intern" })), name: "Adult Intern" };
    expectOk(await runAs(acceptSafeguardingDefinition, {}, partner, deps));
    for (const intern of [minor, adult]) {
      const { applicationId } = expectOk(await runAs(applyDefinition, { programmeId, statement }, intern, deps));
      expectOk(await runAs(moveApplicationDefinition, { applicationId, action: "offer" }, partner, deps));
    }
    const rows = (await listApplicants(partner, programmeId, time.clock.now()))!;
    const row = (name: string) => rows.find((candidate) => candidate.studentName === name)!;
    expect(row(minor.name)).toMatchObject({ email: null, phone: null, under18: true });
    expect(row(adult.name)).toMatchObject({ phone: "+923001234567", under18: false });
    expect(row(adult.name).email).toContain("@");
    // The age is worked out on the app clock: on their 18th birthday the details appear.
    time.set("2028-03-01T09:00:00Z");
    expect((await listApplicants(partner, programmeId, time.clock.now()))!.find((candidate) => candidate.studentName === minor.name)).toMatchObject({ under18: false, phone: "+923001234567" });
  });

  it("VINT-12 acceptance: reporting a message creates a ticket with the message attached", async () => {
    const { partner } = await approvedPartner();
    const programmeId = await publishedProgramme(partner);
    const { intern, enrolmentId } = await enrolled(programmeId, partner);
    const { messageId } = expectOk(await runAs(postMessageDefinition, { programmeId, threadKey: enrolmentId, text: "This is rude." }, partner, deps));
    const outsider = await student();
    expect(await runAs(reportMessageDefinition, { messageId, reason: "Abusive" }, outsider, deps)).toMatchObject({ ok: false, status: 404 });
    const { reportId } = expectOk(await runAs(reportMessageDefinition, { messageId, reason: "Abusive language" }, intern, deps));
    const report = await mongoose.connection.collection("internMessageReports").findOne({ _id: reportId as never });
    expect(report).toMatchObject({ status: "open", messageCopy: { text: "This is rude." } });
  });
});
