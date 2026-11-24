import "server-only";

import { z } from "zod";

import { DocumentModel } from "@/features/document-vault/server/document.model";
import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { Role } from "@/lib/permissions/roles";
import { HOUR_MS } from "@/lib/time/clock";

import { type EnrolmentStatus, MESSAGE_MAX, MESSAGE_RETENTION_MONTHS } from "../constants";
import { ageOn, canActForOrg, isManager, orgOf, programmeEndDate, signedIn } from "./access";
import {
  type EnrolmentRecord,
  EnrolmentModel,
  type InternMessageRecord,
  InternMessageModel,
  MessageReportModel,
  type PartnerOrgRecord,
  ProgrammeModel,
  type ProgrammeRecord,
  ProgrammeRatingModel,
} from "./internship.model";
import { hasSafeguarding } from "./programmes";

/** VINT-11: no personal phone numbers or email addresses in messages with a minor. */
const CONTACT_PATTERN = /[\w.+-]+@[\w-]+\.[\w.-]+|(?:\+?\d[\s()-]?){9,}/;

export function containsContactDetails(text: string): boolean {
  return CONTACT_PATTERN.test(text);
}

async function isMinor(studentId: string, now: Date): Promise<boolean> {
  const student = await UserModel.findById(studentId, { dateOfBirth: 1 }).lean();
  const age = ageOn(student?.dateOfBirth, now);
  return age !== null && age < 18;
}

type ThreadAccess = { programme: ProgrammeRecord; enrolment: EnrolmentRecord | null; role: InternMessageRecord["authorRole"]; org: PartnerOrgRecord | null };

/**
 * threadKey "announce" = programme announcements (partners and managers post,
 * enrolled interns read); otherwise an enrolment id = that intern's thread.
 */
async function threadAccess(user: SessionUser, programmeId: string, threadKey: string, writing: boolean): Promise<ThreadAccess> {
  const programme = await ProgrammeModel.findById(programmeId).lean<ProgrammeRecord>();
  if (!programme) throw new AppError("NOT_FOUND", "Programme not found.");
  const staff = await canActForOrg(user, programme.orgId);
  const org = user.role === "partner" ? await orgOf(user) : null;
  const role: InternMessageRecord["authorRole"] = isManager(user) ? "staff" : user.role === "partner" ? "partner" : "student";
  if (threadKey === "announce") {
    if (staff) return { programme, enrolment: null, role, org };
    const enrolled = await EnrolmentModel.exists({ programmeId, studentId: user.id, status: op({ $in: ["enrolled", "active", "completed"] as EnrolmentStatus[] }) });
    if (!enrolled || writing) throw new AppError("NOT_FOUND", "Thread not found.");
    return { programme, enrolment: null, role, org };
  }
  const enrolment = await EnrolmentModel.findOne({ _id: threadKey, programmeId }).lean<EnrolmentRecord>();
  if (!enrolment || (!staff && enrolment.studentId !== user.id)) throw new AppError("NOT_FOUND", "Thread not found.");
  return { programme, enrolment, role, org };
}

export const postMessageInput = z.object({
  programmeId: z.uuid(),
  threadKey: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1).max(MESSAGE_MAX),
  documentId: z.uuid().nullable().default(null),
});

export const postMessageDefinition = {
  name: "internships.message-post",
  access: { kind: "authenticated" },
  input: postMessageInput,
  rateLimit: { limit: 120, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const { programme, enrolment, role, org } = await threadAccess(user, input.programmeId, input.threadKey, true);
    const now = ctx.deps.clock.now();
    const minor = enrolment ? await isMinor(enrolment.studentId, now) : false;
    if (minor) {
      // VINT-11: supervisors must have accepted the safeguarding code, and no personal contact details are shared.
      if (role === "partner" && (!org || !hasSafeguarding(org, user.id))) throw new AppError("FORBIDDEN", "Accept the safeguarding code before messaging interns under 18.");
      if (containsContactDetails(input.text)) throw new AppError("BUSINESS_RULE_VIOLATION", "Personal phone numbers and email addresses can't be shared with interns under 18. Keep talking here.", [{ field: "text", code: "contact_details", message: "Remove phone numbers and emails." }]);
    }
    if (input.documentId && !(await DocumentModel.exists({ _id: input.documentId, ownerId: user.id }))) throw new AppError("VALIDATION_FAILED", "Attach one of your own documents.", [{ field: "documentId", code: "invalid_value", message: "Attach one of your documents." }]);
    // VINT-12: kept for the programme plus 12 months.
    const deleteAfter = new Date(`${programmeEndDate(programme)}T00:00:00Z`);
    deleteAfter.setUTCMonth(deleteAfter.getUTCMonth() + MESSAGE_RETENTION_MONTHS);
    const [message] = await InternMessageModel.create([
      { programmeId: programme._id, orgId: programme.orgId, threadKey: input.threadKey, authorId: user.id, authorRole: role, text: input.text, documentId: input.documentId, involvesMinor: minor, reported: false, deleteAfter, createdAt: now },
    ]);
    if (!message) throw new Error("Message not saved");
    if (minor && role !== "student") {
      await recordAudit({ actor: actorOf(user), action: "internships.minor_message", targetType: "internMessage", targetId: message._id, meta: ctx.meta, after: { programmeId: programme._id, enrolmentId: enrolment?._id } });
    }
    const deps = ctx.deps;
    ctx.defer(async () => {
      const recipients = input.threadKey === "announce"
        ? (await EnrolmentModel.find({ programmeId: programme._id, status: op({ $in: ["enrolled", "active"] as EnrolmentStatus[] }) }, { studentId: 1 }).lean()).map((row) => row.studentId)
        : role === "student"
          ? programme.supervisorIds
          : enrolment
            ? [enrolment.studentId]
            : [];
      const ids: string[] = [];
      for (const recipient of recipients) if (recipient !== user.id) ids.push(...(await notify(recipient, "internship.update", { programme: programme.title, message: input.threadKey === "announce" ? "There's a new announcement." : "You have a new message." }, deps)).deliveryIds);
      await sendQueuedEmails(ids, deps);
    });
    return { messageId: message._id };
  },
} satisfies GuardDefinition<typeof postMessageInput, { messageId: string }>;

export type MessageView = { id: string; authorName: string; authorRole: string; mine: boolean; text: string; documentId: string | null; createdAt: string };

export async function listThread(user: SessionUser, programmeId: string, threadKey: string): Promise<MessageView[] | null> {
  try {
    await threadAccess(user, programmeId, threadKey, false);
  } catch {
    return null;
  }
  const messages = await InternMessageModel.find({ programmeId, threadKey }).sort({ createdAt: 1 }).limit(500).lean<InternMessageRecord[]>();
  const authors = await UserModel.find({ _id: op({ $in: [...new Set(messages.map((message) => message.authorId))] }) }, { name: 1 }).lean();
  return messages.map((message) => ({
    id: message._id,
    authorName: authors.find((author) => author._id === message.authorId)?.name ?? "Deleted user",
    authorRole: message.authorRole,
    mine: message.authorId === user.id,
    text: message.text,
    documentId: message.documentId,
    createdAt: message.createdAt.toISOString(),
  }));
}

const reportInput = z.object({ messageId: z.uuid(), reason: z.string().trim().min(5).max(1000) });

/** VINT-12: reporting a message opens a ticket with a copy of it for the programme managers. */
export const reportMessageDefinition = {
  name: "internships.message-report",
  access: { kind: "authenticated" },
  input: reportInput,
  rateLimit: { limit: 20, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const message = await InternMessageModel.findById(input.messageId).lean<InternMessageRecord>();
    if (!message) throw new AppError("NOT_FOUND", "Message not found.");
    await threadAccess(user, message.programmeId, message.threadKey, false);
    const now = ctx.deps.clock.now();
    let reportId: string;
    try {
      const [report] = await MessageReportModel.create([
        { messageId: message._id, programmeId: message.programmeId, reporterId: user.id, reason: input.reason, messageCopy: { authorId: message.authorId, text: message.text, createdAt: message.createdAt }, status: "open", resolution: null, createdAt: now, updatedAt: now },
      ]);
      if (!report) throw new Error("Report not saved");
      reportId = report._id;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === 11000) throw new AppError("INVALID_STATE", "You've already reported this message.");
      throw error;
    }
    await InternMessageModel.updateOne({ _id: message._id }, { $set: { reported: true } });
    await recordAudit({ actor: actorOf(user), action: "internships.message_reported", targetType: "internMessage", targetId: message._id, meta: ctx.meta, after: { reportId } });
    const deps = ctx.deps;
    ctx.defer(async () => {
      const managers = await UserModel.find({ role: op({ $in: ["admin", "super_admin"] as Role[] }), status: "active" }, { _id: 1 }).lean();
      const ids: string[] = [];
      for (const manager of managers) ids.push(...(await notify(manager._id, "account.notice", { title: "Internship message reported", message: "A message in an internship programme was reported. Check the reports list." }, deps)).deliveryIds);
      await sendQueuedEmails(ids, deps);
    });
    return { reportId };
  },
} satisfies GuardDefinition<typeof reportInput, { reportId: string }>;

const closeReportInput = z.object({ reportId: z.uuid(), resolution: z.string().trim().min(5).max(2000) });

export const closeReportDefinition = {
  name: "internships.report-close",
  access: { kind: "permission", permission: "internship:manage" },
  input: closeReportInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const updated = await MessageReportModel.updateOne({ _id: input.reportId, status: "open" }, { $set: { status: "closed", resolution: input.resolution, updatedAt: ctx.deps.clock.now() } });
    if (updated.modifiedCount === 0) throw new AppError("NOT_FOUND", "No open report with that id.");
    await recordAudit({ actor: actorOf(user), action: "internships.report_closed", targetType: "internMessageReport", targetId: input.reportId, meta: ctx.meta, after: { resolution: input.resolution } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof closeReportInput, { ok: true }>;

/** VINT-11: messages with minors, for the programme manager's audit view. */
export async function minorMessages(limit = 200): Promise<(InternMessageRecord & { authorName: string; programmeTitle: string })[]> {
  const messages = await InternMessageModel.find({ involvesMinor: true }).sort({ createdAt: -1 }).limit(limit).lean<InternMessageRecord[]>();
  const [authors, programmes] = await Promise.all([
    UserModel.find({ _id: op({ $in: [...new Set(messages.map((message) => message.authorId))] }) }, { name: 1 }).lean(),
    ProgrammeModel.find({ _id: op({ $in: [...new Set(messages.map((message) => message.programmeId))] }) }, { title: 1 }).lean(),
  ]);
  return messages.map((message) => ({ ...message, authorName: authors.find((author) => author._id === message.authorId)?.name ?? "Deleted user", programmeTitle: programmes.find((programme) => programme._id === message.programmeId)?.title ?? "" }));
}

export async function openReports() {
  return MessageReportModel.find({ status: "open" }).sort({ createdAt: 1 }).limit(200).lean();
}

// ─── Ratings (VINT-10) ─────────────────────────────────────────────────────

const rateProgrammeInput = z.object({ enrolmentId: z.uuid(), programmeStars: z.number().int().min(1).max(5), supervisorStars: z.number().int().min(1).max(5), comment: z.string().trim().max(2000).default("") });

/** Students rate after completing; the public average shows from 5 ratings. */
export const rateProgrammeDefinition = {
  name: "internships.rate-programme",
  access: { kind: "authenticated" },
  input: rateProgrammeInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const enrolment = await EnrolmentModel.findOne({ _id: input.enrolmentId, studentId: user.id }).lean<EnrolmentRecord>();
    if (!enrolment) throw new AppError("NOT_FOUND", "Internship not found.");
    if (!["completed", "incomplete"].includes(enrolment.status)) throw new AppError("INVALID_STATE", "You can rate the programme once it has finished.");
    try {
      await ProgrammeRatingModel.create([{ _id: enrolment._id, programmeId: enrolment.programmeId, studentId: user.id, programmeStars: input.programmeStars, supervisorStars: input.supervisorStars, comment: input.comment, createdAt: ctx.deps.clock.now() }]);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === 11000) throw new AppError("INVALID_STATE", "You've already rated this programme.");
      throw error;
    }
    await ProgrammeModel.updateOne({ _id: enrolment.programmeId }, { $inc: { ratingCount: 1, ratingTotal: input.programmeStars } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof rateProgrammeInput, { ok: true }>;

const rateInternInput = z.object({ enrolmentId: z.uuid(), stars: z.number().int().min(1).max(5), comment: z.string().trim().max(2000).default("") });

/** Partners rate interns; only admins see it. */
export const rateInternDefinition = {
  name: "internships.rate-intern",
  access: { kind: "authenticated" },
  input: rateInternInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const enrolment = await EnrolmentModel.findById(input.enrolmentId).lean<EnrolmentRecord>();
    if (!enrolment || !(await canActForOrg(user, enrolment.orgId))) throw new AppError("NOT_FOUND", "Intern not found.");
    await EnrolmentModel.updateOne({ _id: enrolment._id }, { $set: { internRating: { stars: input.stars, comment: input.comment, by: user.id }, updatedAt: ctx.deps.clock.now() } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof rateInternInput, { ok: true }>;

/** VINT-12 retention: delete messages past the programme + 12 months. */
export async function deleteExpiredMessages(now: Date): Promise<number> {
  return (await InternMessageModel.deleteMany({ deleteAfter: op({ $lte: now }) })).deletedCount;
}

export async function partnerOrgFor(user: SessionUser): Promise<PartnerOrgRecord | null> {
  if (isManager(user)) return null;
  return orgOf(user);
}
