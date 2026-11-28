import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { DocumentModel, type DocumentVersionRecord, DocumentVersionModel } from "@/features/document-vault/server/document.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { appSecretFor } from "@/lib/auth/auth";
import type { SessionUser } from "@/lib/auth/session";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { readFile } from "@/lib/storage/file-store";
import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";

import { managedEnrolment, signedIn } from "./access";
import { type SubmissionRecord, SubmissionModel } from "./internship.model";

/**
 * VINT-05, R83, QA bug #19: the partner reviewing a task must be able to open
 * the file the intern submitted. This does not open the student's vault to the
 * partner: the link covers one submission's file, as it was when submitted, for
 * the person who asked for it, for 5 minutes (same rule as DOC-03 downloads).
 */
const LINK_MINUTES = 5;

function signLink(submissionId: string, versionId: string, userId: string, expires: number, secret: string): string {
  return createHmac("sha256", secret).update(`vint-submission-link:${submissionId}:${versionId}:${userId}:${expires}`).digest("base64url");
}

/**
 * The submission's latest file, checked again on every call: the caller's
 * organisation runs the enrolment (or they're a manager), the file belongs to
 * the intern, and the version is the one in the vault when the work was sent.
 */
async function submittedFile(user: SessionUser, submissionId: string): Promise<{ submission: SubmissionRecord; version: DocumentVersionRecord }> {
  const submission = await SubmissionModel.findById(submissionId).lean<SubmissionRecord>();
  if (!submission) throw new AppError("NOT_FOUND", "Submission not found.");
  await managedEnrolment(user, submission.enrolmentId);
  const attempt = submission.attempts.findLast((candidate) => candidate.kind === "file" && candidate.documentId);
  const document = attempt?.documentId ? await DocumentModel.findOne({ _id: attempt.documentId, ownerId: submission.studentId }).lean() : null;
  const version = document
    ? await DocumentVersionModel.findOne({ documentId: document._id, ownerId: submission.studentId, createdAt: op({ $lte: attempt!.at }) })
        .sort({ version: -1 })
        .lean<DocumentVersionRecord>()
    : null;
  if (!version) throw new AppError("NOT_FOUND", "This submission has no file.");
  if (version.scanStatus !== "clean" || !version.fileId) throw new AppError("FORBIDDEN", "This file failed the virus check and can't be opened.");
  return { submission, version };
}

const linkInput = z.object({ submissionId: z.uuid() });

export const submissionFileLinkDefinition = {
  name: "internships.submission-file-link",
  access: { kind: "authenticated" },
  input: linkInput,
  rateLimit: { limit: 300, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const { submission, version } = await submittedFile(user, input.submissionId);
    const expires = ctx.deps.clock.now().getTime() + LINK_MINUTES * MINUTE_MS;
    const signature = signLink(submission._id, version._id, user.id, expires, appSecretFor(ctx.deps.env));
    const query = new URLSearchParams({ sub: submission._id, v: version._id, e: String(expires), s: signature });
    return { url: `/api/v1/internships/submission-file?${query.toString()}` };
  },
} satisfies GuardDefinition<typeof linkInput, { url: string }>;

const downloadInput = z.object({ sub: z.uuid(), v: z.uuid(), e: z.coerce.number().int(), s: z.string().trim().max(100) });

export type SubmissionFile = { bytes: Uint8Array; name: string; mime: string };

/** GET /api/v1/internships/submission-file: signature, expiry, person and ownership checked again; every download logged. */
export const downloadSubmissionFileDefinition = {
  name: "internships.submission-file",
  access: { kind: "authenticated" },
  input: downloadInput,
  handler: async (input, ctx): Promise<SubmissionFile> => {
    const user = signedIn(ctx.user);
    const expected = Buffer.from(signLink(input.sub, input.v, user.id, input.e, appSecretFor(ctx.deps.env)));
    const given = Buffer.from(input.s);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw new AppError("FORBIDDEN", "This link isn't valid.");
    if (ctx.deps.clock.now().getTime() > input.e) throw new AppError("FORBIDDEN", "This link has expired. Open the submission again.");
    const { submission, version } = await submittedFile(user, input.sub);
    if (version._id !== input.v) throw new AppError("FORBIDDEN", "This link is out of date. Open the submission again.");
    const file = await readFile(version.fileId!);
    if (!file || file.ownerId !== submission.studentId) throw new AppError("NOT_FOUND", "File not found.");
    await recordAudit({ actor: actorOf(user), action: "internships.submission_file_downloaded", targetType: "submission", targetId: submission._id, meta: ctx.meta, after: { versionId: version._id } });
    return { bytes: file.bytes, name: `submission-${submission.taskKey}.${version.extension}`, mime: version.mime };
  },
} satisfies GuardDefinition<typeof downloadInput, SubmissionFile>;
