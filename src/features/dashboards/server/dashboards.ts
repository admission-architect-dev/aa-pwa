import "server-only";

import mongoose from "mongoose";

import { ApplicationModel, type ApplicationRecord } from "@/features/applications/server/application.model";
import { listApplications } from "@/features/applications/server/applications";
import { BookingModel, type BookingRecord } from "@/features/bookings/server/booking.model";
import { DocumentModel, type DocumentRecord } from "@/features/document-vault/server/document.model";
import { getChecklist } from "@/features/document-vault/server/documents";
import { listOwnEnrolments, progressFor } from "@/features/internships/server/delivery";
import { EnrolmentModel, InternApplicationModel, PartnerOrgModel, ProgrammeModel } from "@/features/internships/server/internship.model";
import { LeadModel } from "@/features/leads/server/lead.model";
import { QuestionModel } from "@/features/mock-engine/server/engine.model";
import { OrderModel } from "@/features/payments/server/payment.model";
import { ProfileModel, TestScoreModel } from "@/features/profiles/server/profile.model";
import { PsyResultModel } from "@/features/psychometric/server/psy.model";
import { ServiceRequestModel } from "@/features/service-requests/server/service.model";
import { SupportTicketModel } from "@/features/support/server/support.model";
import type { SessionUser } from "@/lib/auth/session";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { spendSummary } from "@/lib/guard/guard-jobs";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

/**
 * DASH-01: one function per dashboard, each reading only what the role may see
 * (the same scoping as the rest of the app). Computed per request and never
 * shared between users (DASH-03, SRD 2.4).
 */
const ASSIGNED = ["confirmed", "completed", "no_show"] as BookingRecord["status"][];
const ACTIVE_APPLICATION = ["planning", "documents_pending", "ready"] as ApplicationRecord["status"][];

/** Midnight to midnight in Pakistan for a moment. */
function karachiDay(now: Date): { start: Date; end: Date } {
  const local = new Date(now.getTime() + 5 * HOUR_MS);
  const start = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 5 * HOUR_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

export type SessionRow = { id: string; name: string; startAt: string; withName: string };

async function sessionsFor(filter: Record<string, unknown>, now: Date, limit: number, counterpart: "studentId" | "mentorId"): Promise<SessionRow[]> {
  const bookings = await BookingModel.find({ ...filter, status: "confirmed", startAt: op({ $gte: now }) }).sort({ startAt: 1 }).limit(limit).lean<BookingRecord[]>();
  const people = await UserModel.find({ _id: op({ $in: bookings.map((booking) => booking[counterpart]) }) }, { name: 1 }).lean();
  return bookings.map((booking) => ({ id: booking._id, name: booking.sessionName, startAt: booking.startAt.toISOString(), withName: people.find((person) => person._id === booking[counterpart])?.name ?? "" }));
}

// ─── Student ───────────────────────────────────────────────────────────────

export type StudentDashboard = {
  nextSteps: { label: string; href: string }[];
  deadlines: { label: string; date: string; href: string; daysLeft: number }[];
  documents: { approved: number; required: number };
  applications: { total: number; submitted: number; offers: number };
  sessions: SessionRow[];
  scores: { exam: string; score: number; source: string }[];
  internships: { id: string; title: string; completion: number; atRisk: boolean }[];
};

export async function studentDashboard(user: SessionUser, now: Date): Promise<StudentDashboard> {
  const [profile, applications, checklist, sessions, scores, enrolments, psy] = await Promise.all([
    ProfileModel.findById(user.id, { academic: 1 }).lean(),
    listApplications(user.id, now),
    getChecklist(user.id),
    sessionsFor({ studentId: user.id }, now, 5, "mentorId"),
    TestScoreModel.find({ userId: user.id, component: "overall" }).sort({ createdAt: -1 }).limit(20).lean(),
    listOwnEnrolments(user.id),
    PsyResultModel.exists({ userId: user.id }),
  ]);
  const requiredSlots = checklist.items.filter((item) => item.need === "required").flatMap((item) => item.slots);
  const documents = { approved: requiredSlots.filter((slot) => slot.review === "approved").length, required: requiredSlots.length };
  const nextSteps: StudentDashboard["nextSteps"] = [];
  if (user.status === "pending_guardian_consent") nextSteps.push({ label: "Ask a parent or guardian to approve your account", href: "/guardian" });
  if (!profile?.academic?.targetLevel || (profile.academic.targetCountries ?? []).length === 0) nextSteps.push({ label: "Add your study goals to your profile", href: "/profile" });
  if (!psy) nextSteps.push({ label: "Take the 7-minute career test", href: "/career-test" });
  if (documents.required > 0 && documents.approved < documents.required) nextSteps.push({ label: `Upload your documents (${documents.approved} of ${documents.required} approved)`, href: "/documents" });
  if (applications.length === 0) nextSteps.push({ label: "Shortlist universities and add your applications", href: "/university-finder" });
  if (sessions.length === 0) nextSteps.push({ label: "Book a session with a mentor", href: "/mentorship" });

  const deadlines = applications
    .filter((application) => application.daysLeft !== null && application.daysLeft >= 0 && application.daysLeft <= 60 && ["planning", "documents_pending", "ready"].includes(application.status))
    .map((application) => ({ label: `${application.universityName} deadline`, date: application.deadline ?? "", href: `/command-center/${application.id}`, daysLeft: application.daysLeft ?? 0 }));
  const offers = await InternApplicationModel.find({ studentId: user.id, status: "offered", offerExpiresAt: op({ $gt: now }) }).lean();
  for (const offer of offers) {
    const daysLeft = Math.ceil(((offer.offerExpiresAt?.getTime() ?? 0) - now.getTime()) / DAY_MS);
    deadlines.push({ label: "Reply to an internship offer", date: offer.offerExpiresAt?.toISOString().slice(0, 10) ?? "", href: `/internships/applications/${offer._id}`, daysLeft });
  }
  deadlines.sort((a, b) => a.daysLeft - b.daysLeft);

  const seen = new Set<string>();
  const latestScores = scores.filter((score) => (seen.has(score.exam) ? false : (seen.add(score.exam), true))).map((score) => ({ exam: score.exam, score: score.score, source: score.source }));

  const internships = await Promise.all(
    enrolments
      .filter((enrolment) => ["enrolled", "active"].includes(enrolment.status))
      .map(async (enrolment) => {
        const record = await EnrolmentModel.findById(enrolment.id).lean();
        const progress = record ? await progressFor(record, now) : null;
        return { id: enrolment.id, title: enrolment.programmeTitle, completion: progress?.completionPercent ?? 0, atRisk: progress?.atRisk ?? false };
      }),
  );

  return {
    nextSteps: nextSteps.slice(0, 5),
    deadlines: deadlines.slice(0, 6),
    documents,
    applications: { total: applications.length, submitted: applications.filter((application) => !["planning", "documents_pending", "ready"].includes(application.status)).length, offers: applications.filter((application) => application.status.startsWith("offer")).length },
    sessions,
    scores: latestScores,
    internships,
  };
}

// ─── Counsellor (mentor) ───────────────────────────────────────────────────

export type CounsellorDashboard = {
  students: { id: string; name: string; inactive: boolean }[];
  leads: { id: string; name: string; hoursLeft: number }[];
  today: SessionRow[];
  documentsToReview: { documentId: string; studentId: string; studentName: string; typeKey: string }[];
  deadlines: { applicationId: string; studentName: string; universityName: string; deadline: string }[];
};

export async function assignedStudentIds(mentorId: string): Promise<string[]> {
  return (await BookingModel.distinct("studentId", { mentorId, status: op({ $in: ASSIGNED }) })).map(String);
}

export async function counsellorDashboard(user: SessionUser, now: Date): Promise<CounsellorDashboard> {
  const studentIds = await assignedStudentIds(user.id);
  const day = karachiDay(now);
  const [students, leads, today, documents, applications, active] = await Promise.all([
    UserModel.find({ _id: op({ $in: studentIds }) }, { name: 1 }).sort({ name: 1 }).lean(),
    LeadModel.find({ ownerId: user.id, status: "new" }).sort({ slaDueAt: 1 }).limit(20).lean(),
    sessionsFor({ mentorId: user.id, startAt: op({ $gte: day.start, $lt: day.end }) }, day.start, 20, "studentId"),
    DocumentModel.find({ ownerId: op({ $in: studentIds }), sharedWithMentors: true, review: "pending", latestVersion: op({ $gte: 1 }) }).sort({ updatedAt: 1 }).limit(20).lean<DocumentRecord[]>(),
    ApplicationModel.find({ studentId: op({ $in: studentIds }), status: op({ $in: ACTIVE_APPLICATION }), deadlineAt: op({ $gte: now, $lte: new Date(now.getTime() + 14 * DAY_MS) }) }).sort({ deadlineAt: 1 }).limit(20).lean<ApplicationRecord[]>(),
    // Inactive: no sign-in session used in the last 30 days.
    mongoose.connection.collection<{ userId: string; updatedAt: Date }>("sessions").distinct("userId", { userId: { $in: studentIds }, updatedAt: { $gte: new Date(now.getTime() - 30 * DAY_MS) } }),
  ]);
  const name = (id: string) => students.find((student) => student._id === id)?.name ?? "";
  return {
    students: students.map((student) => ({ id: student._id, name: student.name, inactive: !active.map(String).includes(student._id) })),
    leads: leads.map((lead) => ({ id: lead._id, name: lead.name, hoursLeft: Math.round((lead.slaDueAt.getTime() - now.getTime()) / HOUR_MS) })),
    today,
    documentsToReview: documents.map((document) => ({ documentId: document._id, studentId: document.ownerId, studentName: name(document.ownerId), typeKey: document.typeKey })),
    deadlines: applications.map((application) => ({ applicationId: application._id, studentName: name(application.studentId), universityName: application.universityName, deadline: application.deadline ?? "" })),
  };
}

// ─── Admin and Super Admin ─────────────────────────────────────────────────

export type AdminDashboard = {
  tiles: { label: string; value: number; href: string; warn: boolean }[];
  superAdmin: { spend: { label: string; percent: number }[] } | null;
};

export async function adminDashboard(user: SessionUser, now: Date): Promise<AdminDashboard> {
  const day = karachiDay(now);
  const [newLeads, overdueLeads, sessionsToday, paidToday, services, partners, programmes, questions, support, documents] = await Promise.all([
    LeadModel.countDocuments({ status: "new" }),
    LeadModel.countDocuments({ status: "new", slaDueAt: op({ $lt: now }) }),
    BookingModel.countDocuments({ status: "confirmed", startAt: op({ $gte: day.start, $lt: day.end }) }),
    OrderModel.countDocuments({ status: "paid", paidAt: op({ $gte: day.start, $lt: day.end }) }),
    ServiceRequestModel.countDocuments({ status: "submitted" }),
    PartnerOrgModel.countDocuments({ status: op({ $in: ["applied", "under_review"] as ("applied" | "under_review")[] }) }),
    ProgrammeModel.countDocuments({ status: "in_review" }),
    QuestionModel.countDocuments({ status: "in_review" }),
    SupportTicketModel.countDocuments({ status: "open" }),
    DocumentModel.countDocuments({ review: "pending", latestVersion: op({ $gte: 1 }) }),
  ]);
  const tiles: AdminDashboard["tiles"] = [
    { label: "New enquiries", value: newLeads, href: "/admin/leads", warn: false },
    { label: "Enquiries past 24 hours", value: overdueLeads, href: "/admin/leads", warn: overdueLeads > 0 },
    { label: "Sessions today", value: sessionsToday, href: "/admin/bookings", warn: false },
    { label: "Payments today", value: paidToday, href: "/admin/payments", warn: false },
    { label: "New service requests", value: services, href: "/admin/service-requests", warn: services > 0 },
    { label: "Documents to review", value: documents, href: "/admin/users", warn: false },
    { label: "Support questions open", value: support, href: "/admin/support", warn: support > 0 },
    { label: "Partners to verify", value: partners, href: "/admin/internships", warn: partners > 0 },
    { label: "Programmes to review", value: programmes, href: "/admin/internships/programmes", warn: programmes > 0 },
    { label: "Questions to review", value: questions, href: "/admin/question-bank", warn: false },
  ];
  const superAdmin = user.role === "super_admin" ? { spend: (await spendSummary(now)).providers.map((provider) => ({ label: provider.label, percent: provider.percent })) } : null;
  return { tiles, superAdmin };
}

// ─── Parent (read-only) ────────────────────────────────────────────────────

export type ParentDashboard = {
  children: { id: string; name: string; sessions: SessionRow[]; applications: { total: number; submitted: number; offers: number }; payments: { id: string; label: string; totalMinor: number; currency: string; paidAt: string }[] }[];
};

/** Linked children's progress, sessions and payments. No chats, notes or documents (SRD 4.17a). */
export async function parentDashboard(user: SessionUser, now: Date): Promise<ParentDashboard> {
  const links = await GuardianLinkModel.find({ guardianId: user.id, status: "accepted" }, { studentId: 1 }).lean();
  const children = await UserModel.find({ _id: op({ $in: links.map((link) => link.studentId) }) }, { name: 1 }).lean();
  return {
    children: await Promise.all(
      children.map(async (child) => {
        const [sessions, applications, orders] = await Promise.all([
          sessionsFor({ studentId: child._id }, now, 5, "mentorId"),
          ApplicationModel.find({ studentId: child._id }, { status: 1 }).lean(),
          OrderModel.find({ beneficiaryId: child._id, status: op({ $in: ["paid", "partially_refunded", "refunded"] as ("paid" | "partially_refunded" | "refunded")[] }) }).sort({ paidAt: -1 }).limit(10).lean(),
        ]);
        return {
          id: child._id,
          name: child.name,
          sessions,
          applications: { total: applications.length, submitted: applications.filter((application) => !ACTIVE_APPLICATION.includes(application.status)).length, offers: applications.filter((application) => application.status.startsWith("offer")).length },
          payments: orders.map((order) => ({ id: order._id, label: order.productName, totalMinor: order.totalMinor, currency: order.currency, paidAt: order.paidAt?.toISOString().slice(0, 10) ?? "" })),
        };
      }),
    ),
  };
}
