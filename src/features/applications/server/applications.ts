import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";

import { BookingModel } from "@/features/bookings/server/booking.model";
import { callPagePath } from "@/features/bookings/server/booking-video";
import { appliesTo } from "@/features/document-vault/catalogue";
import { DocumentModel, type DocumentRecord } from "@/features/document-vault/server/document.model";
import { documentTypes, isAssignedMentor } from "@/features/document-vault/server/documents";
import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { ProfileModel } from "@/features/profiles/server/profile.model";
import { getSetting } from "@/features/settings/server/settings";
import { CourseModel, type CourseRecord } from "@/features/university-finder/server/university.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";
import { localToUtc } from "@/lib/time/zoned";

import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  BEFORE_SUBMISSION,
  type ChecklistStatus,
  MAX_APPLICATIONS,
  REMINDER_DAYS,
  ROUTES,
  STATUS_LABELS,
} from "../constants";
import { type StatusChange, studentStatusProblem } from "../status-rules";
import { ApplicationModel, type ApplicationRecord, CalendarFeedModel } from "./application.model";

type AppDeps = Pick<ServerDeps, "env" | "clock" | "email">;

/** Deadlines are days; one ends at 23:59 in Pakistan, where students are. */
export const DEADLINE_ZONE = "Asia/Karachi";

function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

// ─── Access (RBAC-02): the student, a counsellor with the permission, or an assigned mentor ──

export async function canManageApplications(user: SessionUser, studentId: string): Promise<boolean> {
  if (user.id === studentId && user.role === "student") return true;
  return isCounsellor(user, studentId);
}

/** Counsellors approve checklist items; students can't (APP-02). */
export async function isCounsellor(user: SessionUser, studentId: string): Promise<boolean> {
  if (user.permissions.has("application:manage")) return true;
  return user.role === "mentor" && (await isAssignedMentor(user.id, studentId));
}

async function applicationFor(user: SessionUser, applicationId: string): Promise<ApplicationRecord> {
  const application = await ApplicationModel.findById(applicationId).lean<ApplicationRecord>();
  // Someone else's application answers 404, not 403, so ids can't be probed.
  if (!application || !(await canManageApplications(user, application.studentId))) throw new AppError("NOT_FOUND", "Application not found.");
  return application;
}

// ─── Checklist (APP-02) ────────────────────────────────────────────────────

async function checklistTemplate(country: string, studentId: string, courseLevel: string | null): Promise<ApplicationRecord["checklist"]> {
  const [keys, types, profile] = await Promise.all([getSetting("applications.checklistTypes"), documentTypes(), ProfileModel.findById(studentId, { academic: 1 }).lean()]);
  const level = courseLevel ?? profile?.academic.targetLevel ?? null;
  return keys.flatMap((key) => {
    const definition = types.find((type) => type.key === key);
    if (!definition || !appliesTo(definition, { destinations: [country], level })) return [];
    return Array.from({ length: definition.slots }, (_, index) => ({
      typeKey: definition.key,
      slot: index + 1,
      title: definition.slots > 1 ? `${definition.title} ${index + 1}` : definition.title,
      approvedBy: null,
      approvedAt: null,
    }));
  });
}

export type ChecklistView = { typeKey: string; slot: number; title: string; status: ChecklistStatus; documentId: string | null };

/** Status comes from the Document Vault file plus the counsellor's approval on this application. */
export function checklistStatus(line: ApplicationRecord["checklist"][number], document: Pick<DocumentRecord, "latestVersion" | "review"> | undefined): ChecklistStatus {
  if (!document || document.latestVersion < 1 || document.review === "rejected") return "missing";
  return line.approvedAt ? "approved" : "uploaded";
}

async function checklistViews(application: Pick<ApplicationRecord, "studentId" | "checklist">): Promise<ChecklistView[]> {
  const documents = await DocumentModel.find({ ownerId: application.studentId, typeKey: op({ $in: application.checklist.map((line) => line.typeKey) }) }).lean<DocumentRecord[]>();
  return application.checklist.map((line) => {
    const document = documents.find((candidate) => candidate.typeKey === line.typeKey && candidate.slot === line.slot);
    return { typeKey: line.typeKey, slot: line.slot, title: line.title, status: checklistStatus(line, document), documentId: document?._id ?? null };
  });
}

/** QA #20: every checklist line has a file uploaded (approved or not). */
async function allDocumentsUploaded(studentId: string, checklist: ApplicationRecord["checklist"]): Promise<boolean> {
  return (await checklistViews({ studentId, checklist })).every((line) => line.status !== "missing");
}

/** QA #20: students follow the status order; counsellors and assigned mentors may correct anything. */
async function assertStatusChange(user: SessionUser, studentId: string, change: Omit<StatusChange, "documentsUploaded">, checklist: ApplicationRecord["checklist"]): Promise<void> {
  if (change.from === change.to || (await isCounsellor(user, studentId))) return;
  const documentsUploaded = await allDocumentsUploaded(studentId, checklist);
  const problem = studentStatusProblem({ ...change, documentsUploaded });
  if (problem) throw new AppError("BUSINESS_RULE_VIOLATION", problem, [{ field: "status", code: "status_not_allowed", message: problem }]);
}

// ─── Create and update (APP-01) ────────────────────────────────────────────

const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-15");
const studentIdField = z.string().trim().min(1).max(64);

const detailsFields = {
  universityName: z.string().trim().min(2).max(200),
  courseName: z.string().trim().min(2).max(200),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use a two-letter country code"),
  intake: z.object({ month: z.number().int().min(1).max(12), year: z.number().int().min(2020).max(2100) }),
  route: z.enum(ROUTES),
  deadline: isoDate.nullable().default(null),
  feePaid: z.object({ amountMinor: z.number().int().min(0).max(1_000_000_000), currency: z.enum(["PKR", "USD", "GBP", "EUR", "CAD", "AUD"]) }).nullable().default(null),
  decisionNote: z.string().trim().max(2000).default(""),
};

export const createInput = z.object({
  /** Omitted: the signed-in student's own. */
  studentId: studentIdField.optional(),
  /** Start from a finder course (fills university, course and country). */
  courseId: z.uuid().optional(),
  ...detailsFields,
  // APP-01: checked in the handler so an unknown status is 422, not a generic 400.
  status: z.string().trim().max(40).default("planning"),
  /** An application started before the tracker: a past deadline is allowed and flagged. */
  imported: z.boolean().default(false),
});

function parseStatus(value: string): ApplicationStatus {
  if (!(APPLICATION_STATUSES as readonly string[]).includes(value)) {
    throw new AppError("BUSINESS_RULE_VIOLATION", "That isn't a valid application status.", [{ field: "status", code: "invalid_value", message: `Use one of: ${APPLICATION_STATUSES.join(", ")}.` }]);
  }
  return value as ApplicationStatus;
}

function deadlineEnd(deadline: string): Date {
  const end = localToUtc(deadline, "23:59", DEADLINE_ZONE);
  if (!end) throw new AppError("VALIDATION_FAILED", "That deadline isn't a real date.", [{ field: "deadline", code: "invalid_value", message: "Use a real date." }]);
  return end;
}

/** Thresholds that are already behind us when a deadline is set, so no late burst of old reminders. */
function passedThresholds(deadlineAt: Date, now: Date): number[] {
  const daysLeft = (deadlineAt.getTime() - now.getTime()) / DAY_MS;
  return REMINDER_DAYS.filter((days) => days > daysLeft);
}

export const createApplicationDefinition = {
  name: "applications.create",
  access: { kind: "authenticated" },
  input: createInput,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const studentId = input.studentId ?? user.id;
    if (!(await canManageApplications(user, studentId))) throw new AppError("FORBIDDEN", "You can't add applications for this student.");
    const status = parseStatus(input.status);
    if ((await ApplicationModel.countDocuments({ studentId })) >= MAX_APPLICATIONS) throw new AppError("BUSINESS_RULE_VIOLATION", `Up to ${MAX_APPLICATIONS} applications can be tracked.`);
    const now = ctx.deps.clock.now();
    let deadlineAt: Date | null = null;
    let deadlineFlagged = false;
    if (input.deadline) {
      deadlineAt = deadlineEnd(input.deadline);
      if (deadlineAt.getTime() <= now.getTime()) {
        if (!input.imported) throw new AppError("VALIDATION_FAILED", "The deadline has to be in the future.", [{ field: "deadline", code: "invalid_value", message: "Pick a future date, or mark this as an earlier application." }]);
        deadlineFlagged = true;
      }
    }
    let course: CourseRecord | null = null;
    if (input.courseId) {
      course = await CourseModel.findById(input.courseId).lean<CourseRecord>();
      if (!course) throw new AppError("NOT_FOUND", "Course not found.");
    }
    const country = course?.country ?? input.country;
    const checklist = await checklistTemplate(country, studentId, course?.level ?? null);
    await assertStatusChange(user, studentId, { from: null, to: status, imported: input.imported }, checklist);
    const [created] = await ApplicationModel.create([
      {
        studentId,
        universityName: course?.universityName ?? input.universityName,
        courseName: course?.name ?? input.courseName,
        courseId: course?._id ?? null,
        country,
        intake: input.intake,
        route: input.route,
        deadline: input.deadline,
        deadlineAt,
        deadlineFlagged,
        status,
        history: [{ status, at: now, by: user.id }],
        feePaid: input.feePaid,
        decisionNote: input.decisionNote,
        checklist,
        remindersSent: deadlineAt && !deadlineFlagged ? passedThresholds(deadlineAt, now) : [...REMINDER_DAYS],
        createdBy: user.id,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    if (!created) throw new Error("Application not created");
    await recordAudit({ actor: actorOf(user), action: "applications.created", targetType: "application", targetId: created._id, meta: ctx.meta, after: { studentId, universityName: created.universityName, status } });
    return { applicationId: created._id, deadlineFlagged };
  },
} satisfies GuardDefinition<typeof createInput, { applicationId: string; deadlineFlagged: boolean }>;

export const updateInput = z.object({
  applicationId: z.uuid(),
  ...detailsFields,
  status: z.string().trim().max(40),
});

export const updateApplicationDefinition = {
  name: "applications.update",
  access: { kind: "authenticated" },
  input: updateInput,
  rateLimit: { limit: 200, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const before = await applicationFor(user, input.applicationId);
    const status = parseStatus(input.status);
    await assertStatusChange(user, before.studentId, { from: before.status, to: status, imported: false }, before.checklist);
    const now = ctx.deps.clock.now();
    const set: Record<string, unknown> = {
      universityName: input.universityName,
      courseName: input.courseName,
      country: input.country,
      intake: input.intake,
      route: input.route,
      feePaid: input.feePaid,
      decisionNote: input.decisionNote,
      status,
      updatedAt: now,
    };
    if (input.deadline !== before.deadline) {
      if (input.deadline) {
        const deadlineAt = deadlineEnd(input.deadline);
        if (deadlineAt.getTime() <= now.getTime()) throw new AppError("VALIDATION_FAILED", "The deadline has to be in the future.", [{ field: "deadline", code: "invalid_value", message: "Pick a future date." }]);
        Object.assign(set, { deadline: input.deadline, deadlineAt, deadlineFlagged: false, remindersSent: passedThresholds(deadlineAt, now) });
      } else Object.assign(set, { deadline: null, deadlineAt: null, deadlineFlagged: false, remindersSent: [...REMINDER_DAYS] });
    }
    const update: Record<string, unknown> = { $set: set };
    // APP-01: every status change is recorded.
    if (status !== before.status) update.$push = { history: { status, at: now, by: user.id } };
    await ApplicationModel.updateOne({ _id: before._id }, update);
    if (status !== before.status) {
      await recordAudit({ actor: actorOf(user), action: "applications.status_changed", targetType: "application", targetId: before._id, meta: ctx.meta, before: { status: before.status }, after: { status } });
    }
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof updateInput, { ok: true }>;

const applicationIdInput = z.object({ applicationId: z.uuid() });

export const deleteApplicationDefinition = {
  name: "applications.delete",
  access: { kind: "authenticated" },
  input: applicationIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const application = await applicationFor(user, input.applicationId);
    await ApplicationModel.deleteOne({ _id: application._id });
    await recordAudit({ actor: actorOf(user), action: "applications.deleted", targetType: "application", targetId: application._id, meta: ctx.meta, before: { studentId: application.studentId, universityName: application.universityName, status: application.status } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof applicationIdInput, { ok: true }>;

const checklistInput = z.object({ applicationId: z.uuid(), typeKey: z.string().trim().max(40), slot: z.number().int().min(1).max(20), approved: z.boolean() });

/** APP-02: a counsellor approves (or un-approves) an uploaded item. Students can't. */
export const approveChecklistItemDefinition = {
  name: "applications.checklist-approve",
  access: { kind: "authenticated" },
  input: checklistInput,
  rateLimit: { limit: 300, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const application = await applicationFor(user, input.applicationId);
    if (!(await isCounsellor(user, application.studentId))) throw new AppError("FORBIDDEN", "Only a counsellor can approve checklist items.");
    const line = application.checklist.find((item) => item.typeKey === input.typeKey && item.slot === input.slot);
    if (!line) throw new AppError("NOT_FOUND", "That item isn't on this checklist.");
    if (input.approved) {
      const document = await DocumentModel.findOne({ ownerId: application.studentId, typeKey: input.typeKey, slot: input.slot }).lean<DocumentRecord>();
      if (checklistStatus({ ...line, approvedAt: null }, document ?? undefined) === "missing") throw new AppError("INVALID_STATE", "The student hasn't uploaded this document yet.");
    }
    const now = ctx.deps.clock.now();
    await ApplicationModel.updateOne(
      { _id: application._id },
      { $set: { "checklist.$[line].approvedBy": input.approved ? user.id : null, "checklist.$[line].approvedAt": input.approved ? now : null, updatedAt: now } },
      { arrayFilters: [{ "line.typeKey": input.typeKey, "line.slot": input.slot }] },
    );
    await recordAudit({ actor: actorOf(user), action: input.approved ? "applications.item_approved" : "applications.item_unapproved", targetType: "application", targetId: application._id, meta: ctx.meta, after: { typeKey: input.typeKey, slot: input.slot } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof checklistInput, { ok: true }>;

// ─── Reading ───────────────────────────────────────────────────────────────

export type ApplicationSummary = {
  id: string;
  universityName: string;
  courseName: string;
  country: string;
  intake: { month: number; year: number };
  route: ApplicationRecord["route"];
  deadline: string | null;
  deadlineFlagged: boolean;
  daysLeft: number | null;
  status: ApplicationStatus;
  statusLabel: string;
  checklistDone: number;
  checklistTotal: number;
};

export async function listApplications(studentId: string, now: Date): Promise<ApplicationSummary[]> {
  const applications = await ApplicationModel.find({ studentId }).sort({ deadlineAt: 1, createdAt: 1 }).lean<ApplicationRecord[]>();
  const documents = await DocumentModel.find({ ownerId: studentId }).lean<DocumentRecord[]>();
  return applications.map((application) => {
    const statuses = application.checklist.map((line) => checklistStatus(line, documents.find((document) => document.typeKey === line.typeKey && document.slot === line.slot)));
    return {
      id: application._id,
      universityName: application.universityName,
      courseName: application.courseName,
      country: application.country,
      intake: application.intake,
      route: application.route,
      deadline: application.deadline,
      deadlineFlagged: application.deadlineFlagged,
      daysLeft: application.deadlineAt ? Math.ceil((application.deadlineAt.getTime() - now.getTime()) / DAY_MS) : null,
      status: application.status,
      statusLabel: STATUS_LABELS[application.status],
      checklistDone: statuses.filter((status) => status === "approved").length,
      checklistTotal: statuses.length,
    };
  });
}

export type ApplicationDetail = {
  application: Omit<ApplicationRecord, "history" | "checklist" | "remindersSent"> & { history: { status: ApplicationStatus; label: string; at: string; byStudent: boolean }[] };
  checklist: ChecklistView[];
  canApprove: boolean;
};

export async function getApplication(user: SessionUser, applicationId: string): Promise<ApplicationDetail | null> {
  if (!z.uuid().safeParse(applicationId).success) return null;
  const application = await ApplicationModel.findById(applicationId).lean<ApplicationRecord>();
  if (!application || !(await canManageApplications(user, application.studentId))) return null;
  const { history } = application;
  const rest = {
    _id: application._id,
    studentId: application.studentId,
    universityName: application.universityName,
    courseName: application.courseName,
    courseId: application.courseId,
    country: application.country,
    intake: application.intake,
    route: application.route,
    deadline: application.deadline,
    deadlineAt: application.deadlineAt,
    deadlineFlagged: application.deadlineFlagged,
    status: application.status,
    feePaid: application.feePaid,
    decisionNote: application.decisionNote,
    createdBy: application.createdBy,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
  };
  return {
    application: { ...rest, history: history.map((entry) => ({ status: entry.status, label: STATUS_LABELS[entry.status], at: entry.at.toISOString(), byStudent: entry.by === application.studentId })) },
    checklist: await checklistViews(application),
    canApprove: await isCounsellor(user, application.studentId),
  };
}

// ─── Deadline reminders (APP-03) ───────────────────────────────────────────

/**
 * Sends the 30-, 14-, 7- and 1-day reminders. Each threshold is claimed with
 * an atomic update before sending, so a restart or an overlapping run can't
 * send the same one twice. If several are due at once (a late deadline), only
 * the nearest is sent and the rest are marked done.
 */
export async function runApplicationsJob(deps: AppDeps): Promise<{ reminders: number }> {
  const now = deps.clock.now();
  const horizon = new Date(now.getTime() + Math.max(...REMINDER_DAYS) * DAY_MS);
  const due = await ApplicationModel.find(
    { status: op({ $in: BEFORE_SUBMISSION }), deadlineAt: op({ $gt: now, $lte: horizon }), deadlineFlagged: false },
    { _id: 1, deadlineAt: 1, remindersSent: 1 },
  )
    .limit(2000)
    .lean<Pick<ApplicationRecord, "_id" | "deadlineAt" | "remindersSent">[]>();
  let reminders = 0;
  for (const candidate of due) {
    if (!candidate.deadlineAt) continue;
    const daysLeft = (candidate.deadlineAt.getTime() - now.getTime()) / DAY_MS;
    const reached = REMINDER_DAYS.filter((days) => daysLeft <= days && !candidate.remindersSent.includes(days));
    if (reached.length === 0) continue;
    const nearest = Math.min(...reached);
    const claimed = await ApplicationModel.findOneAndUpdate(
      { _id: candidate._id, remindersSent: op({ $ne: nearest }), status: op({ $in: BEFORE_SUBMISSION }) },
      { $addToSet: { remindersSent: op({ $each: reached }) } },
      { returnDocument: "after" },
    ).lean<ApplicationRecord>();
    if (!claimed) continue;
    const result = await notify(claimed.studentId, "application.deadline", { universityName: claimed.universityName, courseName: claimed.courseName, days: String(nearest), deadline: claimed.deadline ?? "", applicationId: claimed._id }, deps);
    await sendQueuedEmails(result.deliveryIds, deps);
    reminders += 1;
  }
  return { reminders };
}

const noInput = z.object({});

/** POST /api/v1/jobs/applications, hourly, with the job secret. */
export const applicationsJobDefinition = {
  name: "jobs.applications",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => runApplicationsJob(ctx.deps),
} satisfies GuardDefinition<typeof noInput, { reminders: number }>;

// ─── Calendar feed (APP-04) ────────────────────────────────────────────────

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates (or replaces) the private feed link; the old link stops working at once. */
export const createCalendarFeedDefinition = {
  name: "applications.calendar-create",
  access: { kind: "authenticated" },
  input: noInput,
  rateLimit: { limit: 10, windowMs: HOUR_MS },
  handler: async (_input, ctx) => {
    const user = signedIn(ctx.user);
    const token = randomBytes(32).toString("base64url");
    await CalendarFeedModel.updateOne({ _id: user.id }, { $set: { tokenHash: hashToken(token), createdAt: ctx.deps.clock.now() } }, { upsert: true });
    await recordAudit({ actor: actorOf(user), action: "calendar.feed_created", targetType: "user", targetId: user.id, meta: ctx.meta });
    return { path: `/api/v1/calendar?token=${token}` };
  },
} satisfies GuardDefinition<typeof noInput, { path: string }>;

export const revokeCalendarFeedDefinition = {
  name: "applications.calendar-revoke",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = signedIn(ctx.user);
    await CalendarFeedModel.deleteOne({ _id: user.id });
    await recordAudit({ actor: actorOf(user), action: "calendar.feed_revoked", targetType: "user", targetId: user.id, meta: ctx.meta });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof noInput, { ok: true }>;

export async function hasCalendarFeed(userId: string): Promise<boolean> {
  return Boolean(await CalendarFeedModel.exists({ _id: userId }));
}

function icsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function icsText(value: string): string {
  return value.replace(/[\\;,]/g, (match) => `\\${match}`).replace(/\r?\n/g, "\\n");
}

const feedInput = z.object({ token: z.string().trim().regex(/^[A-Za-z0-9_-]{43}$/) });

/** GET /api/v1/calendar?token=…: deadlines and confirmed sessions. Unknown or revoked token: 404. */
export const calendarFeedDefinition = {
  name: "applications.calendar-feed",
  access: { kind: "public" },
  input: feedInput,
  rateLimit: { limit: 120, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const feed = await CalendarFeedModel.findOne({ tokenHash: hashToken(input.token) }).lean();
    if (!feed) throw new AppError("NOT_FOUND", "Calendar not found.");
    const now = ctx.deps.clock.now();
    const [applications, bookings] = await Promise.all([
      ApplicationModel.find({ studentId: feed._id, deadline: op({ $ne: null }) }).lean<ApplicationRecord[]>(),
      BookingModel.find({ $or: [{ studentId: feed._id }, { mentorId: feed._id }], status: "confirmed", startAt: op({ $gte: new Date(now.getTime() - 30 * DAY_MS) }) }).lean(),
    ]);
    const events: string[] = [];
    for (const application of applications) {
      if (!application.deadline) continue;
      const day = application.deadline.replace(/-/g, "");
      const next = new Date(`${application.deadline}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      events.push(
        "BEGIN:VEVENT",
        `UID:deadline-${application._id}@admission-architect`,
        `DTSTAMP:${icsDate(now)}`,
        `DTSTART;VALUE=DATE:${day}`,
        `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`,
        `SUMMARY:${icsText(`Deadline: ${application.universityName}, ${application.courseName}`)}`,
        `DESCRIPTION:${icsText(`Status: ${STATUS_LABELS[application.status]}`)}`,
        "END:VEVENT",
      );
    }
    for (const booking of bookings) {
      events.push(
        "BEGIN:VEVENT",
        `UID:${booking._id}@admission-architect`,
        `DTSTAMP:${icsDate(now)}`,
        `DTSTART:${icsDate(booking.startAt)}`,
        `DTEND:${icsDate(booking.endAt)}`,
        `SUMMARY:${icsText(`Admission Architect: ${booking.sessionName}`)}`,
        // BOOK-05: our own call page, never the video provider's room.
        `URL:${ctx.deps.env.appUrl}${callPagePath(booking, feed._id)}`,
        "END:VEVENT",
      );
    }
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Admission Architect//Calendar//EN", "X-WR-CALNAME:Admission Architect", "METHOD:PUBLISH", ...events, "END:VCALENDAR"];
    return { text: `${lines.join("\r\n")}\r\n` };
  },
} satisfies GuardDefinition<typeof feedInput, { text: string }>;
