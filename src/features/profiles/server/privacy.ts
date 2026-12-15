import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import mongoose from "mongoose";
import { z } from "zod";

import { clearSessionCookies } from "@/features/auth/server/set-cookies";
import { DocumentModel, DocumentVersionModel, StorageUsageModel } from "@/features/document-vault/server/document.model";
import { SpeakingAttemptModel, SpeakingQuotaModel } from "@/features/speaking-ai/server/speaking.model";
import { TutorQuotaModel } from "@/features/test-prep-tutor/server/tutor.model";
import { ApplicationModel, CalendarFeedModel } from "@/features/applications/server/application.model";
import { CertificateModel, EnrolmentModel, InternApplicationModel, InternMessageModel, ProgrammeRatingModel, SubmissionModel } from "@/features/internships/server/internship.model";
import { PsyResultModel } from "@/features/psychometric/server/psy.model";
import { ConversationModel, SupportTicketModel } from "@/features/support/server/support.model";
import { LabPracticeModel, LabPresenceModel } from "@/features/lab/server/lab.model";
import { PushQueueModel, PushSubscriptionModel } from "@/features/notifications/server/push";
import { ServiceRequestModel } from "@/features/service-requests/server/service.model";
import { FavouriteModel, ShortlistModel } from "@/features/university-finder/server/university.model";
import { ACTIVE_BOOKING_STATUSES } from "@/features/bookings/constants/booking.constants";
import { BookingLockModel, BookingModel, BookingNoteModel, MentorProfileModel } from "@/features/bookings/server/booking.model";
import { LeadActivityModel, LeadModel } from "@/features/leads/server/lead.model";
import { EssayGradeModel, ExamAttemptModel, ExposureModel } from "@/features/mock-engine/server/engine.model";
import { MockAttemptModel } from "@/features/mock-tests/server/mock.model";
import { DeliveryModel, NotificationModel, NotificationPreferenceModel } from "@/features/notifications/server/notification.model";
import { EntitlementModel, InvoiceModel, OrderModel } from "@/features/payments/server/payment.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { GuardianInviteModel, GuardianLinkModel } from "@/lib/auth/guardian.model";
import { verifyPassword } from "@/lib/auth/password";
import { revokeSessions } from "@/lib/auth/revoked-sessions";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { createZip, type ZipEntry } from "@/lib/files/zip";
import type { ServerDeps } from "@/lib/server-deps";
import { deleteFile, deleteFilesOwnedBy, listFilesOwnedBy, putFile, readFile } from "@/lib/storage/file-store";
import { DAY_MS, MINUTE_MS } from "@/lib/time/clock";

import { ProfileModel, TestScoreModel } from "./profile.model";
import { AccountDeletionModel, DataExportModel } from "./privacy.model";

/** AUTH-10: personal data is erased this long after a deletion request. */
export const DELETION_GRACE_DAYS = 30;
/** PROF-05: one export per 24 hours; the link works for 24 hours. */
const EXPORT_WINDOW_MS = DAY_MS;
const EXPORT_LINK_MS = DAY_MS;
const BUILD_LOCK_MS = 10 * MINUTE_MS;

type PrivacyDeps = Pick<ServerDeps, "env" | "clock" | "email">;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// ─── PROF-05 data export ───────────────────────────────────────────────────

/**
 * Everything we hold about a person, as JSON sections plus their own files.
 * Modules add a section here as they are built (bookings, payments, documents…).
 * Never include other people's data, internal notes or answer keys.
 */
async function collectExport(userId: string): Promise<ZipEntry[]> {
  const user = await UserModel.findById(userId, { name: 1, email: 1, role: 1, status: 1, dateOfBirth: 1, countryCode: 1, termsVersion: 1, termsAcceptedAt: 1, createdAt: 1 }).lean();
  if (!user) return [];
  const bookings = await BookingModel.find({ $or: [{ studentId: userId }, { bookedBy: userId }] }, { sessionName: 1, startAt: 1, endAt: 1, status: 1, rating: 1, ratingComment: 1 }).lean();
  const sharedNotes = await BookingNoteModel.find({ bookingId: op({ $in: bookings.map((booking) => booking._id) }), private: false }, { _id: 0, bookingId: 1, version: 1, body: 1, actionItems: 1, updatedAt: 1 }).lean();
  const examAttempts = await ExamAttemptModel.find({ userId }, { _id: 0, formKey: 1, exam: 1, mode: 1, status: 1, answers: 1, result: 1, submittedAt: 1 }).lean();
  const internships = {
    applications: await InternApplicationModel.find({ studentId: userId }, { _id: 0, studentId: 0 }).lean(),
    enrolments: await EnrolmentModel.find({ studentId: userId }, { studentId: 0 }).lean(),
    submissions: await SubmissionModel.find({ studentId: userId }, { _id: 0, studentId: 0 }).lean(),
    certificates: await CertificateModel.find({ studentId: userId }, { _id: 0, codeSealed: 0, codeHash: 0 }).lean(),
  };
  const applications = await ApplicationModel.find({ studentId: userId }, { _id: 0, studentId: 0, remindersSent: 0 }).lean();
  const favourites = await FavouriteModel.find({ userId }, { _id: 0, courseId: 1, createdAt: 1 }).lean();
  const shortlist = await ShortlistModel.findById(userId, { _id: 0, items: 1, updatedAt: 1 }).lean();
  const services = await ServiceRequestModel.find({ studentId: userId }, { _id: 0, typeTitle: 1, data: 1, status: 1, quote: 1, messages: 1, createdAt: 1 }).lean();
  const speaking = await SpeakingAttemptModel.find({ userId }, { _id: 0, mode: 1, status: 1, "items.prompt": 1, "items.transcript": 1, result: 1, createdAt: 1 }).lean();
  const essays = await EssayGradeModel.find({ userId, status: "graded" }, { _id: 0, text: 1, words: 1, criteria: 1, score: 1 }).lean();
  const [orders, invoices, entitlements] = await Promise.all([
    OrderModel.find({ $or: [{ payerId: userId }, { beneficiaryId: userId }] }, { _id: 0, productName: 1, status: 1, currency: 1, totalMinor: 1, refundedMinor: 1, couponCode: 1, paidAt: 1, createdAt: 1 }).lean(),
    InvoiceModel.find({ buyerId: userId }, { _id: 0, number: 1, kind: 1, currency: 1, lines: 1, totalMinor: 1, issuedAt: 1 }).lean(),
    EntitlementModel.find({ userId }, { _id: 0, featureKey: 1, quantity: 1, used: 1, startsAt: 1, expiresAt: 1, revokedAt: 1 }).lean(),
  ]);
  const [profile, scores, notifications, leads, attempts, guardianLinks, files] = await Promise.all([
    ProfileModel.findById(userId).lean(),
    TestScoreModel.find({ userId }, { _id: 0, exam: 1, component: 1, score: 1, takenOn: 1, source: 1 }).lean(),
    NotificationModel.find({ userId }, { _id: 0, title: 1, body: 1, readAt: 1, createdAt: 1 }).lean(),
    LeadModel.find({ $or: [{ userId }, { email: user.email }] }, { _id: 0, name: 1, email: 1, phone: 1, destination: 1, level: 1, lastMessage: 1, marketingConsent: 1, createdAt: 1 }).lean(),
    MockAttemptModel.find({ userId }, { _id: 0, formKey: 1, status: 1, startedAt: 1, submittedAt: 1, score: 1, answers: 1 }).lean(),
    GuardianLinkModel.find({ $or: [{ studentId: userId }, { guardianId: userId }] }, { _id: 0, status: 1, createdAt: 1 }).lean(),
    listFilesOwnedBy(userId),
  ]);
  const json = (name: string, value: unknown): ZipEntry => ({ name, data: new TextEncoder().encode(JSON.stringify(value, null, 2)) });
  const entries: ZipEntry[] = [
    json("account.json", { ...user, _id: undefined }),
    json("profile.json", profile ? { ...profile, _id: undefined, photoFileId: undefined } : null),
    json("test-scores.json", scores),
    json("notifications.json", notifications),
    json("enquiries.json", leads),
    json("mock-test-attempts.json", attempts),
    json("guardian-links.json", guardianLinks),
    json("orders.json", orders),
    json("invoices.json", invoices),
    json("access.json", entitlements),
    json("bookings.json", bookings.map((booking) => ({ ...booking, _id: undefined }))),
    json("session-notes.json", sharedNotes),
    json("mock-tests.json", examAttempts),
    json("essay-feedback.json", essays),
    json("speaking-tests.json", speaking),
    json("service-requests.json", services),
    json("applications.json", applications),
    json("internships.json", internships),
    json("career-test.json", await PsyResultModel.find({ userId }, { _id: 0, userId: 0 }).lean()),
    json("university-favourites.json", favourites),
    json("university-shortlist.json", shortlist ?? { items: [] }),
  ];
  const extension: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
  let index = 0;
  for (const file of files) {
    if (file.kind === "data-export" || file.kind === "invoice") continue;
    const stored = await readFile(file.id);
    if (!stored || stored.ownerId !== userId) continue;
    index += 1;
    entries.push({ name: `files/${file.kind}-${index}.${extension[file.contentType] ?? "bin"}`, data: stored.bytes });
  }
  entries.unshift({
    name: "README.txt",
    data: new TextEncoder().encode(
      "Your Admission Architect data export.\nEach .json file is one part of your data. The files folder holds documents and photos you uploaded.\nQuestions: info@theadmissionarchitect.com\n",
    ),
  });
  return entries;
}

/** Builds the ZIP for a pending export and emails the link. Safe to repeat. */
export async function buildExport(userId: string, deps: PrivacyDeps): Promise<boolean> {
  const now = deps.clock.now();
  const claimed = await DataExportModel.findOneAndUpdate(
    { _id: userId, status: "pending", $or: [{ lockedUntil: null }, { lockedUntil: op({ $lte: now }) }] },
    { $set: { lockedUntil: new Date(now.getTime() + BUILD_LOCK_MS) }, $inc: { attempts: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (!claimed) return false;
  try {
    const user = await UserModel.findById(userId, { email: 1, name: 1, status: 1 }).lean();
    if (!user || user.status === "deactivated") {
      await DataExportModel.updateOne({ _id: userId }, { $set: { status: "failed", lockedUntil: null } });
      return false;
    }
    const zip = createZip(await collectExport(userId), now);
    const fileId = await putFile(zip, { ownerId: userId, kind: "data-export", contentType: "application/zip" }, "admission-architect-data.zip");
    const token = randomBytes(32).toString("base64url");
    const readyAt = deps.clock.now();
    const before = await DataExportModel.findOneAndUpdate(
      { _id: userId },
      { $set: { status: "ready", readyAt, fileId, tokenHash: hashToken(token), expiresAt: new Date(readyAt.getTime() + EXPORT_LINK_MS), lockedUntil: null } },
    ).lean();
    if (before?.fileId && before.fileId !== fileId) await deleteFile(before.fileId);
    await deps.email.send({
      to: user.email,
      subject: "Your data export is ready",
      text: [
        `Hi ${user.name},`,
        "",
        "The copy of your Admission Architect data you asked for is ready. Sign in, then use this link to download it:",
        `${deps.env.appUrl}/api/v1/me/export?token=${token}`,
        "",
        "The link works for 24 hours. If you didn't ask for this, change your password.",
      ].join("\n"),
    });
    return true;
  } catch (error) {
    await DataExportModel.updateOne({ _id: userId }, { $set: { lockedUntil: null, status: claimed.attempts >= 3 ? "failed" : "pending" } });
    console.error(JSON.stringify({ level: "error", event: "privacy.export_failed", userId, error: error instanceof Error ? error.message : "unknown" }));
    return false;
  }
}

const noInput = z.object({});

/** PROF-05: request a copy of all your data. Built in the background; the link is emailed. */
export const requestExportDefinition = {
  name: "privacy.request-export",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const fresh = { status: "pending" as const, requestedAt: now, readyAt: null, lockedUntil: null, attempts: 0 };
    const updated = await DataExportModel.updateOne(
      { _id: user.id, requestedAt: op({ $lte: new Date(now.getTime() - EXPORT_WINDOW_MS) }) },
      { $set: fresh },
    );
    if (updated.matchedCount === 0) {
      try {
        await DataExportModel.create([{ _id: user.id, ...fresh, fileId: null, tokenHash: null, expiresAt: null }]);
      } catch (error) {
        if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
          throw new AppError("RATE_LIMITED", "You can ask for one export every 24 hours. Check your email for the last one.");
        }
        throw error;
      }
    }
    await recordAudit({ actor: actorOf(user), action: "privacy.export_requested", targetType: "user", targetId: user.id, meta: ctx.meta });
    const deps = ctx.deps;
    ctx.defer(async () => {
      await buildExport(user.id, deps);
    });
    return { status: "pending" as const };
  },
} satisfies GuardDefinition<typeof noInput, { status: "pending" }>;

export async function getOwnExportStatus(userId: string, now: Date): Promise<{ status: "none" | "pending" | "ready" | "failed"; nextAllowedAt: string | null }> {
  const record = await DataExportModel.findById(userId).lean();
  if (!record) return { status: "none", nextAllowedAt: null };
  const next = new Date(record.requestedAt.getTime() + EXPORT_WINDOW_MS);
  const expired = record.status === "ready" && record.expiresAt !== null && record.expiresAt.getTime() <= now.getTime();
  return { status: expired ? "none" : record.status, nextAllowedAt: next.getTime() > now.getTime() ? next.toISOString() : null };
}

const downloadSchema = z.object({ token: z.string().trim().min(20).max(100) });

export type ExportFile = { bytes: Uint8Array };

/** GET /api/v1/me/export?token=…: only the signed-in owner, with the emailed token, within 24 hours. */
export const downloadExportDefinition = {
  name: "privacy.download-export",
  access: { kind: "authenticated" },
  input: downloadSchema,
  rateLimit: { limit: 20, windowMs: 60 * MINUTE_MS },
  handler: async (input, ctx): Promise<ExportFile> => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const record = await DataExportModel.findById(user.id).lean();
    const now = ctx.deps.clock.now();
    const given = Buffer.from(hashToken(input.token), "hex");
    const valid =
      record?.status === "ready" &&
      record.tokenHash !== null &&
      record.fileId !== null &&
      record.expiresAt !== null &&
      record.expiresAt.getTime() > now.getTime() &&
      timingSafeEqual(Buffer.from(record.tokenHash, "hex"), given);
    if (!valid || !record?.fileId) throw new AppError("NOT_FOUND", "This download link has expired or isn't yours. Ask for a new export.");
    const file = await readFile(record.fileId);
    if (!file || file.ownerId !== user.id) throw new AppError("NOT_FOUND", "This download link has expired. Ask for a new export.");
    await recordAudit({ actor: actorOf(user), action: "privacy.export_downloaded", targetType: "user", targetId: user.id, meta: ctx.meta });
    return { bytes: file.bytes };
  },
} satisfies GuardDefinition<typeof downloadSchema, ExportFile>;

// ─── AUTH-10 account deletion ──────────────────────────────────────────────

/** Whether the person signs in with a password (then deletion asks for it). */
export async function hasPasswordAccount(userId: string): Promise<boolean> {
  const count = await mongoose.connection
    .collection<{ userId: string; providerId: string }>("accounts")
    .countDocuments({ userId, providerId: "credential" }, { limit: 1 });
  return count > 0;
}

const deletionSchema = z.object({
  confirm: z.literal("DELETE", "Type DELETE to confirm"),
  currentPassword: z.string().max(128).optional(),
});

/**
 * AUTH-10: the account is deactivated at once (sign-in refused, every session
 * ended) and erased after the grace period. Accounts with a password must
 * re-enter it, so a borrowed session can't delete the account.
 */
export const requestDeletionDefinition = {
  name: "privacy.request-deletion",
  access: { kind: "authenticated" },
  input: deletionSchema,
  rateLimit: { limit: 5, windowMs: 60 * MINUTE_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (user.role === "super_admin") throw new AppError("FORBIDDEN", "A Super Admin account can't be deleted here. Ask the other Super Admin.");
    const credential = await mongoose.connection
      .collection<{ userId: string; providerId: string; password?: string | null }>("accounts")
      .findOne({ userId: user.id, providerId: "credential" });
    if (credential?.password) {
      const ok = input.currentPassword ? await verifyPassword({ hash: credential.password, password: input.currentPassword }) : false;
      if (!ok) {
        const message = "Your current password is incorrect.";
        throw new AppError("VALIDATION_FAILED", message, [{ field: "currentPassword", code: "invalid_password", message }]);
      }
    }
    const now = ctx.deps.clock.now();
    const eraseAfter = new Date(now.getTime() + DELETION_GRACE_DAYS * DAY_MS);
    await AccountDeletionModel.updateOne(
      { _id: user.id },
      { $set: { requestedAt: now, eraseAfter, erasedAt: null, lockedUntil: null } },
      { upsert: true },
    );
    const account = await UserModel.findOneAndUpdate({ _id: user.id }, { $set: { status: "deactivated", updatedAt: now } }).lean();
    await revokeSessions(user.id, "account_deleted", ctx.deps.clock);
    clearSessionCookies(ctx.cookies);
    await recordAudit({
      actor: actorOf(user),
      action: "account.deletion_requested",
      targetType: "user",
      targetId: user.id,
      meta: ctx.meta,
      before: { status: account?.status ?? null },
      after: { status: "deactivated", eraseAfter },
    });
    const deps = ctx.deps;
    if (account) {
      ctx.defer(async () => {
        await deps.email.send({
          to: account.email,
          subject: "Your account will be deleted",
          text: [
            `Hi ${account.name},`,
            "",
            `We've closed your Admission Architect account as you asked. Your personal data will be erased on ${eraseAfter.toISOString().slice(0, 10)}.`,
            "If you didn't ask for this, or you change your mind before then, reply to this email or write to info@theadmissionarchitect.com.",
          ].join("\n"),
        });
      });
    }
    return { eraseAfter: eraseAfter.toISOString() };
  },
} satisfies GuardDefinition<typeof deletionSchema, { eraseAfter: string }>;

const restoreSchema = z.object({ userId: z.string().trim().min(1).max(64) });

/** An Admin restores an account inside the grace period, on the owner's request. */
export const restoreAccountDefinition = {
  name: "privacy.restore-account",
  access: { kind: "permission", permission: "account:manage" },
  input: restoreSchema,
  handler: async (input, ctx) => {
    const now = ctx.deps.clock.now();
    const removed = await AccountDeletionModel.findOneAndDelete({ _id: input.userId, erasedAt: null, eraseAfter: op({ $gt: now }) }).lean();
    if (!removed) throw new AppError("NOT_FOUND", "There's no pending deletion for this account, or it's already erased.");
    await UserModel.updateOne({ _id: input.userId, status: "deactivated" }, { $set: { status: "active", updatedAt: now } });
    await recordAudit({ actor: actorOf(ctx.user), action: "account.restored", targetType: "user", targetId: input.userId, meta: ctx.meta, before: { status: "deactivated" }, after: { status: "active" } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof restoreSchema, { ok: true }>;

export async function listPendingDeletions(): Promise<{ userId: string; email: string; requestedAt: string; eraseAfter: string }[]> {
  const records = await AccountDeletionModel.find({ erasedAt: null }).sort({ eraseAfter: 1 }).limit(200).lean();
  const users = await UserModel.find({ _id: op({ $in: records.map((record) => record._id) }) }, { email: 1 }).lean();
  const emails = new Map(users.map((user) => [user._id, user.email]));
  return records.map((record) => ({ userId: record._id, email: emails.get(record._id) ?? "", requestedAt: record.requestedAt.toISOString(), eraseAfter: record.eraseAfter.toISOString() }));
}

/**
 * Removes or pseudonymises everything about one person. Idempotent. Records the
 * law requires us to keep (invoices, from the payments module) stay, with the name
 * replaced. Modules add their own erasure here as they are built.
 */
export async function eraseUser(userId: string): Promise<void> {
  const user = await UserModel.findById(userId, { email: 1 }).lean();
  const db = mongoose.connection;
  // Invoices stay for tax law, pseudonymised (AUTH-10). Their PDFs show the old name, so they
  // are deleted and regenerated from the pseudonymised record on the next download.
  await InvoiceModel.updateMany({ buyerId: userId }, { $set: { buyerName: "Deleted user", buyerEmail: null, pdfFileId: null } });
  await deleteFilesOwnedBy(userId);
  await Promise.all([
    ProfileModel.deleteOne({ _id: userId }),
    TestScoreModel.deleteMany({ userId }),
    NotificationModel.deleteMany({ userId }),
    DeliveryModel.deleteMany({ userId }),
    NotificationPreferenceModel.deleteOne({ _id: userId }),
    DataExportModel.deleteOne({ _id: userId }),
    MockAttemptModel.deleteMany({ userId }),
    EntitlementModel.deleteMany({ userId }),
    ExamAttemptModel.deleteMany({ userId }),
    EssayGradeModel.deleteMany({ userId }),
    ExposureModel.deleteMany({ userId }),
    DocumentModel.deleteMany({ ownerId: userId }),
    DocumentVersionModel.deleteMany({ ownerId: userId }),
    StorageUsageModel.deleteOne({ _id: userId }),
    SpeakingAttemptModel.deleteMany({ userId }),
    SpeakingQuotaModel.deleteMany({ userId }),
    TutorQuotaModel.deleteMany({ userId }),
    ServiceRequestModel.deleteMany({ studentId: userId }),
    FavouriteModel.deleteMany({ userId }),
    ApplicationModel.deleteMany({ studentId: userId }),
    PsyResultModel.deleteMany({ userId }),
    LabPracticeModel.deleteMany({ userId }),
    PushSubscriptionModel.deleteMany({ userId }),
    PushQueueModel.deleteMany({ userId }),
    LabPresenceModel.deleteMany({ userId }),
    ConversationModel.deleteMany({ userId }),
    SupportTicketModel.deleteMany({ userId }),
    InternApplicationModel.deleteMany({ studentId: userId }),
    SubmissionModel.deleteMany({ studentId: userId }),
    ProgrammeRatingModel.deleteMany({ studentId: userId }),
    InternMessageModel.deleteMany({ authorId: userId, authorRole: "student" }),
    CalendarFeedModel.deleteOne({ _id: userId }),
    ShortlistModel.deleteOne({ _id: userId }),
    GuardianLinkModel.deleteMany({ $or: [{ studentId: userId }, { guardianId: userId }] }),
    GuardianInviteModel.deleteMany({ studentId: userId }),
    db.collection<{ userId: string }>("sessions").deleteMany({ userId }),
    db.collection<{ userId: string }>("accounts").deleteMany({ userId }),
    db.collection<{ _id: string }>("mfaFactors").deleteOne({ _id: userId }),
  ]);
  // Bookings stay as anonymous history for the mentor's records; future ones are cancelled and
  // their time freed; notes about the person, ratings and their mentor profile are removed.
  const bookings = await BookingModel.find({ $or: [{ studentId: userId }, { mentorId: userId }] }, { _id: 1 }).lean();
  const bookingIds = bookings.map((booking) => booking._id);
  await BookingModel.updateMany(
    { _id: op({ $in: bookingIds }), status: op({ $in: [...ACTIVE_BOOKING_STATUSES] }) },
    { $set: { status: "cancelled", cancelledBy: "system", cancelledAt: new Date(), meetingUrl: null, dailyRoomName: null } },
  );
  await BookingLockModel.deleteMany({ bookingId: op({ $in: bookingIds }) });
  await BookingNoteModel.deleteMany({ bookingId: op({ $in: bookingIds }) });
  await BookingModel.updateMany({ studentId: userId }, { $set: { ratingComment: null } });
  await MentorProfileModel.deleteOne({ _id: userId });
  await EnrolmentModel.updateMany({ studentId: userId }, { $set: { studentId: "deleted", evaluation: null, internRating: null } });
  await CertificateModel.updateMany({ studentId: userId }, { $set: { studentId: "deleted", studentName: "Deleted user", status: "revoked", revokedReason: "Account deleted", revokedAt: new Date() } });
  if (user) {
    const leads = await LeadModel.find({ $or: [{ userId }, { email: user.email }] }, { _id: 1 }).lean();
    const leadIds = leads.map((lead) => lead._id);
    await LeadActivityModel.deleteMany({ leadId: op({ $in: leadIds }) });
    await LeadModel.deleteMany({ _id: op({ $in: leadIds }) });
  }
  // The account record stays (audit entries and invoices point at its id) with no personal data left.
  await UserModel.updateOne(
    { _id: userId },
    {
      $set: {
        name: "Deleted user",
        email: `deleted-${userId}@deleted.invalid`,
        emailVerified: false,
        image: null,
        dateOfBirth: null,
        countryCode: null,
        status: "deactivated",
      },
    },
  );
}

/** Privacy job: builds stuck exports, erases accounts past their grace period, removes expired export files. */
export async function runPrivacyJob(deps: PrivacyDeps): Promise<{ exports: number; erased: number; expired: number }> {
  const now = deps.clock.now();
  let exports = 0;
  const pending = await DataExportModel.find({ status: "pending" }, { _id: 1 }).limit(50).lean();
  for (const record of pending) if (await buildExport(record._id, deps)) exports += 1;

  let erased = 0;
  for (let i = 0; i < 100; i += 1) {
    const claim = await AccountDeletionModel.findOneAndUpdate(
      { erasedAt: null, eraseAfter: op({ $lte: now }), $or: [{ lockedUntil: null }, { lockedUntil: op({ $lte: now }) }] },
      { $set: { lockedUntil: new Date(now.getTime() + BUILD_LOCK_MS) } },
      { returnDocument: "after" },
    ).lean();
    if (!claim) break;
    await eraseUser(claim._id);
    await AccountDeletionModel.updateOne({ _id: claim._id }, { $set: { erasedAt: deps.clock.now(), lockedUntil: null } });
    await recordAudit({ actor: { type: "system", job: "privacy" }, action: "account.erased", targetType: "user", targetId: claim._id });
    erased += 1;
  }

  let expired = 0;
  const old = await DataExportModel.find({ status: "ready", expiresAt: op({ $lte: now }) }).limit(200).lean();
  for (const record of old) {
    if (record.fileId) await deleteFile(record.fileId);
    await DataExportModel.updateOne({ _id: record._id, status: "ready" }, { $set: { fileId: null, tokenHash: null } });
    expired += 1;
  }
  return { exports, erased, expired };
}

/** POST /api/v1/jobs/privacy, hourly, with the job secret. */
export const privacyJobDefinition = {
  name: "jobs.privacy",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => runPrivacyJob(ctx.deps),
} satisfies GuardDefinition<typeof noInput, { exports: number; erased: number; expired: number }>;
