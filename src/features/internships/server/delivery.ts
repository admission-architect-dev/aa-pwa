import "server-only";

import { z } from "zod";

import { DocumentModel, DocumentVersionModel } from "@/features/document-vault/server/document.model";
import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { getSetting } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS } from "@/lib/time/clock";

import { DELIVERABLES, type EnrolmentStatus, type SubmissionStatus } from "../constants";
import { computeProgress, type Progress } from "../progress";
import { isManager, managedEnrolment, managedProgramme, orgOf, ownEnrolment, programmeEndDate, signedIn, todayIn } from "./access";
import { CheckInModel, type CheckInRecord, type EnrolmentRecord, EnrolmentModel, type ProgrammeRecord, ProgrammeModel, type ProgrammeTask, type SubmissionRecord, SubmissionModel } from "./internship.model";

type Deps = Pick<ServerDeps, "env" | "clock" | "email">;
const LIVE: EnrolmentStatus[] = ["enrolled", "active"];

export function tasksOf(programme: Pick<ProgrammeRecord, "milestones">): ProgrammeTask[] {
  return programme.milestones.flatMap((milestone) => milestone.tasks);
}

// ─── Submissions (VINT-05) ─────────────────────────────────────────────────

export const submitWorkInput = z.object({
  enrolmentId: z.uuid(),
  taskKey: z.string().trim().max(40),
  kind: z.enum(DELIVERABLES),
  /** A file already uploaded to the Document Vault (type allowlist, 25 MB, malware scan). */
  documentId: z.uuid().nullable().default(null),
  url: z.string().trim().max(2000).nullable().default(null),
  text: z.string().trim().max(20_000).nullable().default(null),
});

async function assertCleanDocument(documentId: string, ownerId: string): Promise<void> {
  const document = await DocumentModel.findOne({ _id: documentId, ownerId }).lean();
  if (!document || document.latestVersion < 1) throw new AppError("VALIDATION_FAILED", "Upload the file first.", [{ field: "documentId", code: "invalid_value", message: "Upload the file in your documents first." }]);
  const version = await DocumentVersionModel.findOne({ documentId, version: document.latestVersion }).lean();
  if (!version || version.scanStatus !== "clean") throw new AppError("INVALID_STATE", version?.scanStatus === "infected" ? "That file failed the virus check." : "That file is still being checked. Try again in a minute.");
}

export const submitWorkDefinition = {
  name: "internships.submit-work",
  access: { kind: "authenticated" },
  input: submitWorkInput,
  rateLimit: { limit: 100, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const enrolment = await ownEnrolment(user, input.enrolmentId);
    if (!LIVE.includes(enrolment.status)) throw new AppError("INVALID_STATE", "This internship isn't running.");
    const programme = await ProgrammeModel.findById(enrolment.programmeId).lean<ProgrammeRecord>();
    const task = programme ? tasksOf(programme).find((candidate) => candidate.key === input.taskKey) : undefined;
    if (!programme || !task) throw new AppError("NOT_FOUND", "Task not found.");
    if (input.kind !== task.deliverable) throw new AppError("VALIDATION_FAILED", `This task asks for a ${task.deliverable}.`, [{ field: "kind", code: "wrong_deliverable", message: `Submit a ${task.deliverable}.` }]);
    if (input.kind === "file") {
      if (!input.documentId) throw new AppError("VALIDATION_FAILED", "Choose a file.", [{ field: "documentId", code: "required", message: "Choose a file." }]);
      await assertCleanDocument(input.documentId, user.id);
    }
    if (input.kind === "link" && !(input.url && /^https:\/\/[^\s]+$/.test(input.url) && URL.canParse(input.url))) throw new AppError("VALIDATION_FAILED", "Use a full https:// link.", [{ field: "url", code: "invalid_url", message: "Use a full https:// link." }]);
    if (input.kind === "text" && !input.text) throw new AppError("VALIDATION_FAILED", "Write your answer.", [{ field: "text", code: "required", message: "Write your answer." }]);
    const now = ctx.deps.clock.now();
    // Late work is accepted but marked late for the supervisor (VINT-05).
    const late = todayIn(now) > task.dueDate;
    const attempt = { kind: input.kind, documentId: input.kind === "file" ? input.documentId : null, url: input.kind === "link" ? input.url : null, text: input.kind === "text" ? input.text : null, at: now, late };
    const existing = await SubmissionModel.findOne({ enrolmentId: enrolment._id, taskKey: task.key }).lean<SubmissionRecord>();
    if (!existing) {
      try {
        await SubmissionModel.create([{ enrolmentId: enrolment._id, programmeId: programme._id, orgId: programme.orgId, studentId: user.id, taskKey: task.key, status: "submitted", attempts: [attempt], late, revisions: 0, review: null, createdAt: now, updatedAt: now }]);
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === 11000) throw new AppError("INVALID_STATE", "This task was already submitted.");
        throw error;
      }
    } else {
      if (existing.status !== "revision_requested") throw new AppError("INVALID_STATE", "This task was already submitted. You can resubmit when your supervisor asks for changes.");
      const maxRevisions = await getSetting("internships.maxRevisions");
      if (existing.revisions >= maxRevisions) throw new AppError("BUSINESS_RULE_VIOLATION", `Up to ${maxRevisions} revisions are allowed.`);
      const updated = await SubmissionModel.updateOne(
        { _id: existing._id, status: "revision_requested", revisions: existing.revisions },
        { $set: { status: "resubmitted", updatedAt: now }, $inc: { revisions: 1 }, $push: { attempts: attempt } },
      );
      if (updated.modifiedCount === 0) throw new AppError("INVALID_STATE", "This task just changed. Reload and try again.");
    }
    if (enrolment.status === "enrolled") await EnrolmentModel.updateOne({ _id: enrolment._id, status: "enrolled" }, { $set: { status: "active", updatedAt: now }, $push: { history: { status: "active", at: now, by: user.id } } });
    return { late };
  },
} satisfies GuardDefinition<typeof submitWorkInput, { late: boolean }>;

export const reviewInput = z.object({
  submissionId: z.uuid(),
  decision: z.enum(["accepted", "revision_requested", "rejected"]),
  score: z.number().int().min(0).max(100).nullable().default(null),
  feedback: z.string().trim().min(2).max(5000),
});

/** A supervisor (partner) or manager reviews with a score, feedback and a decision. */
export const reviewSubmissionDefinition = {
  name: "internships.review-work",
  access: { kind: "authenticated" },
  input: reviewInput,
  rateLimit: { limit: 500, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const submission = await SubmissionModel.findById(input.submissionId).lean<SubmissionRecord>();
    if (!submission) throw new AppError("NOT_FOUND", "Submission not found.");
    await managedEnrolment(user, submission.enrolmentId);
    const reviewable: SubmissionStatus[] = ["submitted", "under_review", "resubmitted"];
    if (!reviewable.includes(submission.status)) throw new AppError("INVALID_STATE", "This submission isn't waiting for review.");
    const maxRevisions = await getSetting("internships.maxRevisions");
    if (input.decision === "revision_requested" && submission.revisions >= maxRevisions) throw new AppError("BUSINESS_RULE_VIOLATION", "No revisions are left: accept or reject it.");
    const now = ctx.deps.clock.now();
    const updated = await SubmissionModel.updateOne(
      { _id: submission._id, status: op({ $in: reviewable }) },
      { $set: { status: input.decision, review: { score: input.score, feedback: input.feedback, by: user.id, at: now }, updatedAt: now } },
    );
    if (updated.modifiedCount === 0) throw new AppError("INVALID_STATE", "Someone else just reviewed this.");
    await recordAudit({ actor: actorOf(user), action: `internships.work_${input.decision}`, targetType: "internSubmission", targetId: submission._id, meta: ctx.meta, after: { score: input.score } });
    const deps = ctx.deps;
    ctx.defer(async () => {
      const programme = await ProgrammeModel.findById(submission.programmeId, { title: 1 }).lean();
      const words = { accepted: "was accepted", revision_requested: "needs some changes", rejected: "was not accepted" }[input.decision];
      const result = await notify(submission.studentId, "internship.update", { programme: programme?.title ?? "Your internship", message: `Your work on a task ${words}. Open the internship to read the feedback.` }, deps);
      await sendQueuedEmails(result.deliveryIds, deps);
    });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof reviewInput, { ok: true }>;

// ─── Check-ins and attendance (step 6) ─────────────────────────────────────

export const checkInInput = z.object({ programmeId: z.uuid(), title: z.string().trim().min(2).max(200), at: z.iso.datetime(), present: z.array(z.string().trim().max(64)).max(500) });

/** Records one live check-in; everyone enrolled who isn't marked present is absent. */
export const recordCheckInDefinition = {
  name: "internships.check-in",
  access: { kind: "authenticated" },
  input: checkInInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const programme = await managedProgramme(user, input.programmeId);
    const enrolled = (await EnrolmentModel.find({ programmeId: programme._id, status: op({ $in: LIVE }) }, { studentId: 1 }).lean()).map((enrolment) => enrolment.studentId);
    const present = input.present.filter((id) => enrolled.includes(id));
    const now = ctx.deps.clock.now();
    const [created] = await CheckInModel.create([{ programmeId: programme._id, title: input.title, at: new Date(input.at), present, absent: enrolled.filter((id) => !present.includes(id)), recordedBy: user.id, createdAt: now }]);
    if (!created) throw new Error("Check-in not saved");
    return { checkInId: created._id };
  },
} satisfies GuardDefinition<typeof checkInInput, { checkInId: string }>;

// ─── Progress (VINT-06) ────────────────────────────────────────────────────

export async function progressFor(enrolment: Pick<EnrolmentRecord, "_id" | "programmeId" | "studentId">, now: Date, programmeRecord?: ProgrammeRecord): Promise<Progress> {
  const programme = programmeRecord ?? (await ProgrammeModel.findById(enrolment.programmeId).lean<ProgrammeRecord>());
  if (!programme) throw new AppError("NOT_FOUND", "Programme not found.");
  const [submissions, checkIns] = await Promise.all([
    SubmissionModel.find({ enrolmentId: enrolment._id }, { taskKey: 1, status: 1, late: 1 }).lean(),
    CheckInModel.find({ programmeId: programme._id, $or: [{ present: enrolment.studentId }, { absent: enrolment.studentId }] }, { present: 1 }).lean<Pick<CheckInRecord, "present">[]>(),
  ]);
  return computeProgress({
    tasks: tasksOf(programme),
    submissions: submissions.map((submission) => ({ taskKey: submission.taskKey, status: submission.status, late: submission.late })),
    checkIns: checkIns.map((checkIn) => ({ present: checkIn.present.includes(enrolment.studentId) })),
    attendanceThreshold: programme.attendancePercent,
    today: todayIn(now),
  });
}

// ─── Final evaluation and enrolment changes (step 8) ───────────────────────

export const evaluationInput = z.object({
  enrolmentId: z.uuid(),
  skills: z.array(z.object({ skill: z.string().trim().min(2).max(80), rating: z.number().int().min(1).max(5) })).min(1).max(10),
  comments: z.string().trim().min(20).max(5000),
});

export const submitEvaluationDefinition = {
  name: "internships.evaluate",
  access: { kind: "authenticated" },
  input: evaluationInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const enrolment = await managedEnrolment(user, input.enrolmentId);
    if (!LIVE.includes(enrolment.status)) throw new AppError("INVALID_STATE", "This intern isn't on the programme any more.");
    const now = ctx.deps.clock.now();
    await EnrolmentModel.updateOne({ _id: enrolment._id }, { $set: { evaluation: { skills: input.skills, comments: input.comments, by: user.id, at: now }, updatedAt: now } });
    await recordAudit({ actor: actorOf(user), action: "internships.evaluated", targetType: "enrolment", targetId: enrolment._id, meta: ctx.meta });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof evaluationInput, { ok: true }>;

export const enrolmentStatusInput = z.object({ enrolmentId: z.uuid(), status: z.enum(["withdrawn", "removed"]), reason: z.string().trim().min(10).max(1000) });

/** Withdrawing or removing an intern needs a reason and a programme manager (state machine). */
export const changeEnrolmentDefinition = {
  name: "internships.enrolment-change",
  access: { kind: "permission", permission: "internship:manage" },
  input: enrolmentStatusInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const enrolment = await managedEnrolment(user, input.enrolmentId);
    const now = ctx.deps.clock.now();
    const updated = await EnrolmentModel.updateOne(
      { _id: enrolment._id, status: op({ $in: LIVE }) },
      { $set: { status: input.status, statusReason: input.reason, updatedAt: now }, $push: { history: { status: input.status, at: now, by: user.id, reason: input.reason } } },
    );
    if (updated.modifiedCount === 0) throw new AppError("INVALID_STATE", "This intern isn't on the programme any more.");
    await recordAudit({ actor: actorOf(user), action: `internships.enrolment_${input.status}`, targetType: "enrolment", targetId: enrolment._id, meta: ctx.meta, after: { reason: input.reason } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof enrolmentStatusInput, { ok: true }>;

// ─── Views ─────────────────────────────────────────────────────────────────

export type TaskView = ProgrammeTask & { milestone: string; submission: { id: string; status: SubmissionStatus; late: boolean; revisions: number; review: SubmissionRecord["review"]; latest: SubmissionRecord["attempts"][number] | null } | null };

async function taskViews(programme: ProgrammeRecord, enrolmentId: string): Promise<TaskView[]> {
  const submissions = await SubmissionModel.find({ enrolmentId }).lean<SubmissionRecord[]>();
  return programme.milestones.flatMap((milestone) =>
    milestone.tasks.map((task) => {
      const submission = submissions.find((candidate) => candidate.taskKey === task.key);
      return {
        ...task,
        milestone: milestone.title,
        submission: submission ? { id: submission._id, status: submission.status, late: submission.late, revisions: submission.revisions, review: submission.review, latest: submission.attempts.at(-1) ?? null } : null,
      };
    }),
  );
}

export type EnrolmentView = { enrolment: EnrolmentRecord; programme: ProgrammeRecord; endDate: string; tasks: TaskView[]; progress: Progress; studentName: string };

export async function studentEnrolment(user: SessionUser, enrolmentId: string, now: Date): Promise<EnrolmentView | null> {
  if (!z.uuid().safeParse(enrolmentId).success) return null;
  const enrolment = await EnrolmentModel.findOne({ _id: enrolmentId, studentId: user.id }).lean<EnrolmentRecord>();
  return enrolment ? enrolmentView(enrolment, now) : null;
}

export async function staffEnrolment(user: SessionUser, enrolmentId: string, now: Date): Promise<EnrolmentView | null> {
  if (!z.uuid().safeParse(enrolmentId).success) return null;
  try {
    return await enrolmentView(await managedEnrolment(user, enrolmentId), now);
  } catch {
    return null;
  }
}

async function enrolmentView(enrolment: EnrolmentRecord, now: Date): Promise<EnrolmentView | null> {
  const programme = await ProgrammeModel.findById(enrolment.programmeId).lean<ProgrammeRecord>();
  if (!programme) return null;
  const student = await UserModel.findById(enrolment.studentId, { name: 1 }).lean();
  return { enrolment, programme, endDate: programmeEndDate(programme), tasks: await taskViews(programme, enrolment._id), progress: await progressFor(enrolment, now, programme), studentName: student?.name ?? "Deleted user" };
}

export async function listOwnEnrolments(studentId: string): Promise<{ id: string; programmeTitle: string; status: EnrolmentStatus }[]> {
  const enrolments = await EnrolmentModel.find({ studentId }).sort({ createdAt: -1 }).lean<EnrolmentRecord[]>();
  const programmes = await ProgrammeModel.find({ _id: op({ $in: enrolments.map((enrolment) => enrolment.programmeId) }) }, { title: 1 }).lean();
  return enrolments.map((enrolment) => ({ id: enrolment._id, programmeTitle: programmes.find((programme) => programme._id === enrolment.programmeId)?.title ?? "", status: enrolment.status }));
}

export type InternRow = { enrolmentId: string; studentId: string; studentName: string; status: EnrolmentStatus; progress: Progress; hasEvaluation: boolean };

export async function listInterns(user: SessionUser, programmeId: string, now: Date): Promise<InternRow[] | null> {
  let programme: ProgrammeRecord;
  try {
    programme = await managedProgramme(user, programmeId);
  } catch {
    return null;
  }
  const enrolments = await EnrolmentModel.find({ programmeId }).lean<EnrolmentRecord[]>();
  const users = await UserModel.find({ _id: op({ $in: enrolments.map((enrolment) => enrolment.studentId) }) }, { name: 1 }).lean();
  return Promise.all(
    enrolments.map(async (enrolment) => ({
      enrolmentId: enrolment._id,
      studentId: enrolment.studentId,
      studentName: users.find((candidate) => candidate._id === enrolment.studentId)?.name ?? "Deleted user",
      status: enrolment.status,
      progress: await progressFor(enrolment, now, programme),
      hasEvaluation: Boolean(enrolment.evaluation),
    })),
  );
}

/** Submissions waiting for review across what the caller can see (partner: own organisation). */
export async function reviewQueue(user: SessionUser): Promise<(SubmissionRecord & { programmeTitle: string; taskTitle: string; studentName: string })[]> {
  let orgFilter: Record<string, unknown> = {};
  if (!isManager(user)) {
    const org = await orgOf(user);
    if (!org) return [];
    orgFilter = { orgId: org._id };
  }
  const submissions = await SubmissionModel.find({ ...orgFilter, status: op({ $in: ["submitted", "under_review", "resubmitted"] as SubmissionStatus[] }) }).sort({ updatedAt: 1 }).limit(200).lean<SubmissionRecord[]>();
  const programmes = await ProgrammeModel.find({ _id: op({ $in: [...new Set(submissions.map((submission) => submission.programmeId))] }) }).lean<ProgrammeRecord[]>();
  const users = await UserModel.find({ _id: op({ $in: submissions.map((submission) => submission.studentId) }) }, { name: 1 }).lean();
  return submissions.map((submission) => {
    const programme = programmes.find((candidate) => candidate._id === submission.programmeId);
    return {
      ...submission,
      programmeTitle: programme?.title ?? "",
      taskTitle: programme ? (tasksOf(programme).find((task) => task.key === submission.taskKey)?.title ?? submission.taskKey) : submission.taskKey,
      studentName: users.find((candidate) => candidate._id === submission.studentId)?.name ?? "Deleted user",
    };
  });
}

export async function tellAtRisk(enrolment: EnrolmentRecord, programme: ProgrammeRecord, progress: Progress, managers: string[], deps: Deps): Promise<void> {
  const reason = progress.missedDeadlines >= 2 ? `${progress.missedDeadlines} missed deadlines` : `attendance at ${progress.attendancePercent}%`;
  const ids: string[] = [];
  ids.push(...(await notify(enrolment.studentId, "internship.update", { programme: programme.title, message: `You're falling behind (${reason}). Talk to your supervisor this week so you can still complete the programme.` }, deps)).deliveryIds);
  for (const staff of new Set([...programme.supervisorIds, ...managers])) {
    ids.push(...(await notify(staff, "internship.update", { programme: programme.title, message: `An intern is at risk (${reason}).` }, deps)).deliveryIds);
  }
  await sendQueuedEmails(ids, deps);
}
