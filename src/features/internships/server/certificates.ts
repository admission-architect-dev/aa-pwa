import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { appSecretFor } from "@/lib/auth/auth";
import { openSecret, sealSecret } from "@/lib/auth/secret-box";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { AppError } from "@/lib/errors/app-error";
import { createTextPdf } from "@/lib/files/pdf";
import type { ServerDeps } from "@/lib/server-deps";
import { putFile, readFile } from "@/lib/storage/file-store";
import { HOUR_MS } from "@/lib/time/clock";

import { isManager, managedEnrolment, programmeEndDate, signedIn, todayIn } from "./access";
import { progressFor } from "./delivery";
import { type CertificateRecord, CertificateModel, EnrolmentModel, PartnerOrgModel, type ProgrammeRecord, ProgrammeModel } from "./internship.model";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** RFC 4648 base32 without padding: 128 random bits become 26 characters. */
export function base32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

export function hashCode(code: string): string {
  return createHash("sha256").update(code.toUpperCase()).digest("hex");
}

export const CODE_PATTERN = /^[A-Z2-7]{26}$/;

function verifyPath(code: string): string {
  return `/verify/${code}`;
}

// ─── Issue (VINT-07, VINT-08) ──────────────────────────────────────────────

export const issueInput = z.object({
  enrolmentId: z.uuid(),
  /** Super Admin only: issue although the server says not eligible. */
  override: z.boolean().default(false),
  reason: z.string().trim().max(1000).default(""),
});

/**
 * Issues the certificate only when the server says the intern is eligible and
 * the supervisor has submitted the final evaluation; otherwise 409 NOT_ELIGIBLE.
 * The certificate describes only what was done (programme, partner, dates, hours).
 */
export const issueCertificateDefinition = {
  name: "internships.certificate-issue",
  access: { kind: "authenticated" },
  input: issueInput,
  rateLimit: { limit: 200, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const enrolment = await managedEnrolment(user, input.enrolmentId);
    if (await CertificateModel.exists({ enrolmentId: enrolment._id })) throw new AppError("INVALID_STATE", "A certificate was already issued for this intern.");
    if (!["enrolled", "active", "incomplete"].includes(enrolment.status)) throw new AppError("INVALID_STATE", "This intern can't get a certificate.");
    const programme = await ProgrammeModel.findById(enrolment.programmeId).lean<ProgrammeRecord>();
    if (!programme) throw new AppError("NOT_FOUND", "Programme not found.");
    const now = ctx.deps.clock.now();
    const progress = await progressFor(enrolment, now, programme);
    let override: CertificateRecord["override"] = null;
    if (!progress.eligible || !enrolment.evaluation) {
      if (!input.override) throw new AppError("NOT_ELIGIBLE", !enrolment.evaluation ? "The supervisor's final evaluation is needed first." : "The intern hasn't met the completion and attendance rules.");
      if (!user.permissions.has("certificate:revoke")) throw new AppError("FORBIDDEN", "Only a Super Admin can override eligibility.");
      if (input.reason.length < 10) throw new AppError("BUSINESS_RULE_VIOLATION", "An override needs a reason.", [{ field: "reason", code: "reason_required", message: "Say why (at least 10 characters)." }]);
      override = { by: user.id, reason: input.reason };
    }
    // VINT-08, QA bug #18: the certificate states dates and hours, so it can't be
    // issued until the last day has passed (Pakistan time, app clock). Not even a
    // Super Admin override skips this: it would certify hours not yet worked.
    const endDate = programmeEndDate(programme);
    if (todayIn(now) <= endDate) throw new AppError("NOT_ELIGIBLE", `The programme ends on ${endDate}. The certificate can be issued from the next day.`);
    const [student, org] = await Promise.all([UserModel.findById(enrolment.studentId, { name: 1 }).lean(), PartnerOrgModel.findById(programme.orgId, { legalName: 1 }).lean()]);
    const code = base32(randomBytes(16));
    const hours = programme.weeklyHours * programme.durationWeeks;
    const studentName = student?.name ?? "";
    const verifyUrl = `${ctx.deps.env.appUrl}${verifyPath(code)}`;
    const pdf = createTextPdf(
      [
        { text: "Certificate of Completion", size: 24, bold: true },
        { text: "Admission Architect Virtual Internships", size: 11, gapBefore: 4 },
        { text: "This certifies that", gapBefore: 30 },
        { text: studentName, size: 20, bold: true, gapBefore: 6 },
        { text: "completed the virtual internship", gapBefore: 10 },
        { text: programme.title, size: 16, bold: true, gapBefore: 6 },
        { text: `with ${org?.legalName ?? ""}`, gapBefore: 4 },
        { text: `${programme.startDate} to ${endDate} · ${hours} hours`, gapBefore: 14 },
        { text: `Tasks accepted: ${progress.acceptedRequired} of ${progress.requiredTasks} · Attendance: ${progress.attendancePercent}%`, gapBefore: 4 },
        { text: `Certificate ID: ${code}`, bold: true, gapBefore: 40 },
        { text: `Check it is genuine at ${verifyUrl}`, size: 10, gapBefore: 4 },
      ],
      `Certificate ${code}`,
    );
    const pdfFileId = await putFile(pdf, { kind: "certificate", ownerId: enrolment.studentId, contentType: "application/pdf" }, `certificate-${code}.pdf`);
    const [certificate] = await CertificateModel.create([
      {
        codeHash: hashCode(code),
        codeSealed: sealSecret(Buffer.from(code), appSecretFor(ctx.deps.env)),
        enrolmentId: enrolment._id,
        studentId: enrolment.studentId,
        studentName,
        programmeTitle: programme.title,
        partnerName: org?.legalName ?? "",
        startDate: programme.startDate,
        endDate,
        hours,
        status: "valid",
        revokedReason: null,
        revokedAt: null,
        revokedBy: null,
        pdfFileId,
        issuedBy: user.id,
        override,
        createdAt: now,
      },
    ]);
    if (!certificate) throw new Error("Certificate not created");
    await EnrolmentModel.updateOne({ _id: enrolment._id }, { $set: { status: "completed", updatedAt: now }, $push: { history: { status: "completed", at: now, by: user.id, reason: override ? "override" : null } } });
    await recordAudit({ actor: actorOf(user), action: override ? "internships.certificate_issued_override" : "internships.certificate_issued", targetType: "certificate", targetId: certificate._id, meta: ctx.meta, after: { enrolmentId: enrolment._id, override } });
    const deps = ctx.deps;
    ctx.defer(async () => {
      const result = await notify(enrolment.studentId, "certificate.issued", { programme: programme.title }, deps);
      await sendQueuedEmails(result.deliveryIds, deps);
    });
    return { certificateId: certificate._id, code };
  },
} satisfies GuardDefinition<typeof issueInput, { certificateId: string; code: string }>;

const revokeInput = z.object({ certificateId: z.uuid(), reason: z.string().trim().min(10).max(1000) });

/** Super Admin only; the public page then shows "revoked". */
export const revokeCertificateDefinition = {
  name: "internships.certificate-revoke",
  access: { kind: "permission", permission: "certificate:revoke" },
  input: revokeInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    const updated = await CertificateModel.updateOne({ _id: input.certificateId, status: "valid" }, { $set: { status: "revoked", revokedReason: input.reason, revokedAt: now, revokedBy: user.id } });
    if (updated.matchedCount === 0) throw new AppError("NOT_FOUND", "No valid certificate with that id.");
    await recordAudit({ actor: actorOf(user), action: "internships.certificate_revoked", targetType: "certificate", targetId: input.certificateId, meta: ctx.meta, after: { reason: input.reason } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof revokeInput, { ok: true }>;

// ─── Public verification (VINT-07) ─────────────────────────────────────────

export const verifyInput = z.object({ code: z.string().trim().toUpperCase().max(40) });
export type VerifiedCertificate = { studentName: string; programme: string; partner: string; startDate: string; endDate: string; hours: number; status: "valid" | "revoked"; revokedOn: string | null };

/**
 * Anyone (a university) can check a certificate without signing in. Only the
 * minimum fields come back, and guessing is throttled by the rate limit.
 */
export const verifyCertificateDefinition = {
  name: "internships.certificate-verify",
  access: { kind: "public" },
  input: verifyInput,
  rateLimit: { limit: 30, windowMs: HOUR_MS },
  handler: async (input) => {
    const certificate = CODE_PATTERN.test(input.code) ? await CertificateModel.findOne({ codeHash: hashCode(input.code) }).lean<CertificateRecord>() : null;
    if (!certificate) throw new AppError("NOT_FOUND", "No certificate has this ID.");
    return {
      studentName: certificate.studentName,
      programme: certificate.programmeTitle,
      partner: certificate.partnerName,
      startDate: certificate.startDate,
      endDate: certificate.endDate,
      hours: certificate.hours,
      status: certificate.status,
      revokedOn: certificate.revokedAt ? certificate.revokedAt.toISOString().slice(0, 10) : null,
    };
  },
} satisfies GuardDefinition<typeof verifyInput, VerifiedCertificate>;

// ─── Download and listing ──────────────────────────────────────────────────

const downloadInput = z.object({ certificateId: z.uuid() });

export const downloadCertificateDefinition = {
  name: "internships.certificate-download",
  access: { kind: "authenticated" },
  input: downloadInput,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const certificate = await CertificateModel.findById(input.certificateId).lean<CertificateRecord>();
    if (!certificate || (certificate.studentId !== user.id && !isManager(user))) throw new AppError("NOT_FOUND", "Certificate not found.");
    const file = await readFile(certificate.pdfFileId);
    if (!file) throw new AppError("NOT_FOUND", "Certificate file not found.");
    return { bytes: file.bytes, filename: `certificate-${certificate.programmeTitle.replace(/[^\w-]+/g, "-").slice(0, 60)}.pdf` };
  },
} satisfies GuardDefinition<typeof downloadInput, { bytes: Uint8Array; filename: string }>;

export type OwnCertificate = { id: string; code: string; programme: string; partner: string; status: "valid" | "revoked"; verifyPath: string; issuedOn: string };

export async function listOwnCertificates(user: SessionUser, env: ServerDeps["env"]): Promise<OwnCertificate[]> {
  const certificates = await CertificateModel.find({ studentId: user.id }).sort({ createdAt: -1 }).lean<CertificateRecord[]>();
  const secret = appSecretFor(env);
  return certificates.map((certificate) => {
    const code = openSecret(certificate.codeSealed, secret).toString();
    return { id: certificate._id, code, programme: certificate.programmeTitle, partner: certificate.partnerName, status: certificate.status, verifyPath: verifyPath(code), issuedOn: certificate.createdAt.toISOString().slice(0, 10) };
  });
}

export async function listCertificatesForManager(): Promise<CertificateRecord[]> {
  return CertificateModel.find({}).sort({ createdAt: -1 }).limit(300).lean<CertificateRecord[]>();
}
