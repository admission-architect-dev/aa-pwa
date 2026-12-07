import "server-only";

import type { ClientSession } from "mongoose";
import { z } from "zod";

import { DocumentModel } from "@/features/document-vault/server/document.model";
import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { cancelUnpaidOrder, createOrder } from "@/features/payments/server/checkout";
import type { ContextHandler } from "@/features/payments/server/fulfilment";
import { OrderModel, ProductModel } from "@/features/payments/server/payment.model";
import { ProfileModel } from "@/features/profiles/server/profile.model";
import { getSetting } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { assertGuardianConsent } from "@/lib/auth/guardian-consent";
import type { SessionUser } from "@/lib/auth/session";
import { ADULT_AGE, UserModel } from "@/lib/auth/user.model";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS } from "@/lib/time/clock";
import { formatInZone } from "@/lib/time/zoned";

import { type EnrolmentStatus, type InternApplicationStatus, PRE_ENROLMENT, PRE_OFFER, type ProgrammeStatus } from "../constants";
import { ageOn, canActForOrg, orgOf, signedIn, todayIn } from "./access";
import { type EnrolmentRecord, EnrolmentModel, InternApplicationModel, type InternApplicationRecord, ProgrammeModel, type ProgrammeRecord } from "./internship.model";
import { hasSafeguarding } from "./programmes";

type Deps = Pick<ServerDeps, "env" | "clock" | "email">;
const INTERNSHIP_PRODUCT_SKU = "internship-place";

async function tell(studentId: string, programme: string, message: string, deps: Deps): Promise<void> {
  const result = await notify(studentId, "internship.update", { programme, message }, deps);
  await sendQueuedEmails(result.deliveryIds, deps);
}

// ─── Apply (step 3) ────────────────────────────────────────────────────────

export const applyInput = z.object({
  programmeId: z.uuid(),
  statement: z.string().trim().min(50, "Write at least 50 characters").max(3000),
  /** A CV from the student's Document Vault. */
  cvDocumentId: z.uuid().nullable().default(null),
  answers: z.array(z.string().trim().min(1).max(2000)).max(5).default([]),
});

export const applyDefinition = {
  name: "internships.apply",
  access: { kind: "authenticated" },
  input: applyInput,
  rateLimit: { limit: 20, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (user.role !== "student") throw new AppError("FORBIDDEN", "Only students apply for internships.");
    await assertGuardianConsent(user, ctx.deps);
    const now = ctx.deps.clock.now();
    const programme = await ProgrammeModel.findOne({ _id: input.programmeId, status: "published" }).lean<ProgrammeRecord>();
    if (!programme) throw new AppError("NOT_FOUND", "Programme not found.");
    if (programme.deadline < todayIn(now)) throw new AppError("INVALID_STATE", "Applications for this programme have closed.");
    const [account, profile] = await Promise.all([UserModel.findById(user.id, { dateOfBirth: 1 }).lean(), ProfileModel.findById(user.id, { phone: 1 }).lean()]);
    // Step 3 asks for a verified phone. Until SMS verification exists, a phone number on the profile is required (R83).
    if (!profile?.phone) throw new AppError("BUSINESS_RULE_VIOLATION", "Add your phone number to your profile before applying.", [{ field: "phone", code: "phone_required", message: "Add a phone number in your profile." }]);
    const age = ageOn(account?.dateOfBirth, now);
    if (programme.eligibility.minAge !== null && (age === null || age < programme.eligibility.minAge)) throw new AppError("NOT_ELIGIBLE", `This programme is for students aged ${programme.eligibility.minAge} or over.`);
    if (input.answers.length !== programme.screeningQuestions.length) throw new AppError("VALIDATION_FAILED", "Answer every question.", [{ field: "answers", code: "answers_required", message: "Answer every question." }]);
    if (input.cvDocumentId && !(await DocumentModel.exists({ _id: input.cvDocumentId, ownerId: user.id, typeKey: "cv", latestVersion: op({ $gte: 1 }) }))) {
      throw new AppError("VALIDATION_FAILED", "Choose a CV from your document vault.", [{ field: "cvDocumentId", code: "invalid_value", message: "Upload a CV in your documents first." }]);
    }
    try {
      const [created] = await InternApplicationModel.create([
        { programmeId: programme._id, orgId: programme.orgId, studentId: user.id, statement: input.statement, cvDocumentId: input.cvDocumentId, answers: input.answers, status: "submitted", offerExpiresAt: null, orderId: null, history: [{ status: "submitted", at: now, by: user.id }], createdAt: now, updatedAt: now },
      ]);
      if (!created) throw new Error("Application not created");
      return { applicationId: created._id };
    } catch (error) {
      // VINT-03: one application per student per programme (unique index).
      if (error instanceof Error && "code" in error && error.code === 11000) throw new AppError("INVALID_STATE", "You've already applied for this programme.");
      throw error;
    }
  },
} satisfies GuardDefinition<typeof applyInput, { applicationId: string }>;

const applicationIdInput = z.object({ applicationId: z.uuid() });

async function releaseSeat(programmeId: string, session?: ClientSession): Promise<void> {
  await ProgrammeModel.updateOne({ _id: programmeId, seatsTaken: op({ $gt: 0 }) }, { $inc: { seatsTaken: -1 } }, { session });
}

export const withdrawDefinition = {
  name: "internships.withdraw",
  access: { kind: "authenticated" },
  input: applicationIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const application = await InternApplicationModel.findOne({ _id: input.applicationId, studentId: user.id }).lean<InternApplicationRecord>();
    if (!application) throw new AppError("NOT_FOUND", "Application not found.");
    if (!PRE_ENROLMENT.includes(application.status)) throw new AppError("INVALID_STATE", "Ask the programme manager to leave a programme you've started.");
    const now = ctx.deps.clock.now();
    await withTransaction(async (session) => {
      const moved = await InternApplicationModel.updateOne(
        { _id: application._id, status: application.status },
        { $set: { status: "withdrawn", updatedAt: now }, $push: { history: { status: "withdrawn", at: now, by: user.id } } },
        { session },
      );
      if (moved.modifiedCount === 0) throw new AppError("INVALID_STATE", "This application just changed. Reload and try again.");
      if (application.status === "accepted") {
        await releaseSeat(application.programmeId, session);
        const order = application.orderId ? await OrderModel.findById(application.orderId).session(session).lean() : null;
        if (order?.status === "pending") await cancelUnpaidOrder(order, "cancelled", now, session);
      }
    });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof applicationIdInput, { ok: true }>;

// ─── Selection (step 4) ────────────────────────────────────────────────────

const MOVES: Record<string, { from: InternApplicationStatus[]; to: InternApplicationStatus }> = {
  shortlist: { from: ["submitted", "waitlisted"], to: "shortlisted" },
  interview: { from: ["submitted", "shortlisted", "waitlisted"], to: "interview" },
  waitlist: { from: ["submitted", "shortlisted", "interview"], to: "waitlisted" },
  reject: { from: PRE_ENROLMENT.filter((status) => status !== "accepted"), to: "rejected" },
  offer: { from: PRE_OFFER, to: "offered" },
};

export const moveApplicationInput = z.object({ applicationId: z.uuid(), action: z.enum(["shortlist", "interview", "waitlist", "reject", "offer"]), reason: z.string().trim().max(1000).default("") });

/** Partner (own organisation) or programme manager moves an applicant along. */
export const moveApplicationDefinition = {
  name: "internships.application-move",
  access: { kind: "authenticated" },
  input: moveApplicationInput,
  rateLimit: { limit: 500, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const application = await InternApplicationModel.findById(input.applicationId).lean<InternApplicationRecord>();
    if (!application || !(await canActForOrg(user, application.orgId))) throw new AppError("NOT_FOUND", "Application not found.");
    const programme = await ProgrammeModel.findById(application.programmeId).lean<ProgrammeRecord>();
    if (!programme) throw new AppError("NOT_FOUND", "Programme not found.");
    const move = MOVES[input.action]!;
    const now = ctx.deps.clock.now();
    if (input.action === "offer" && !["published", "in_progress"].includes(programme.status)) throw new AppError("INVALID_STATE", "Offers can only be made on a published programme.");
    // VINT-11, QA #28: an interview or offer means contact, so a partner supervisor must have
    // accepted the current safeguarding code before doing either for an applicant under 18.
    if ((input.action === "interview" || input.action === "offer") && user.role === "partner") {
      const applicant = await UserModel.findById(application.studentId).select({ dateOfBirth: 1 }).lean<{ dateOfBirth?: string | null }>();
      const age = ageOn(applicant?.dateOfBirth, now);
      if (age === null || age < ADULT_AGE) {
        const org = await orgOf(user);
        if (!org || !hasSafeguarding(org, user.id)) throw new AppError("FORBIDDEN", "Accept the safeguarding code before inviting or offering applicants under 18.");
      }
    }
    const hours = await getSetting("internships.offerHours");
    const offerExpiresAt = input.action === "offer" ? new Date(now.getTime() + hours * HOUR_MS) : null;
    const updated = await InternApplicationModel.findOneAndUpdate(
      { _id: application._id, status: op({ $in: move.from }) },
      { $set: { status: move.to, offerExpiresAt, updatedAt: now }, $push: { history: { status: move.to, at: now, by: user.id, reason: input.reason || null } } },
      { returnDocument: "after" },
    ).lean<InternApplicationRecord>();
    if (!updated) throw new AppError("INVALID_STATE", `An application that is ${application.status} can't be moved that way.`);
    await recordAudit({ actor: actorOf(user), action: `internships.application_${move.to}`, targetType: "internApplication", targetId: application._id, meta: ctx.meta, before: { status: application.status }, after: { status: move.to } });
    const deps = ctx.deps;
    ctx.defer(async () => {
      if (offerExpiresAt) {
        const profile = await ProfileModel.findById(application.studentId, { timeZone: 1 }).lean();
        const result = await notify(application.studentId, "internship.offer", { programme: programme.title, expiresAt: formatInZone(offerExpiresAt, profile?.timeZone ?? "Asia/Karachi"), applicationId: application._id }, deps);
        await sendQueuedEmails(result.deliveryIds, deps);
      } else if (move.to === "rejected") await tell(application.studentId, programme.title, "Thank you for applying. This time your application wasn't successful.", deps);
      else if (move.to === "interview") await tell(application.studentId, programme.title, "You've been invited to an interview. The partner will be in touch with the details.", deps);
    });
    return { status: move.to };
  },
} satisfies GuardDefinition<typeof moveApplicationInput, { status: InternApplicationStatus }>;

// ─── Accept (steps 4–5, VINT-03) ───────────────────────────────────────────

async function internshipProductId(now: Date, session: ClientSession): Promise<string> {
  const product = await ProductModel.findOneAndUpdate(
    { sku: INTERNSHIP_PRODUCT_SKU },
    { $setOnInsert: { name: "Internship place", description: "A place on a virtual internship", type: "internship", grants: [{ featureKey: "internship_access", quantity: 1, validityDays: null }], periodDays: null, active: true, createdAt: now, updatedAt: now } },
    { upsert: true, returnDocument: "after", session },
  ).lean();
  if (!product) throw new Error("Internship product missing");
  return product._id;
}

function enrolmentFor(application: InternApplicationRecord, now: Date, by: string) {
  return { _id: application._id, programmeId: application.programmeId, orgId: application.orgId, studentId: application.studentId, status: "enrolled" as const, statusReason: null, evaluation: null, atRisk: false, atRiskAlertedAt: null, internRating: null, history: [{ status: "enrolled" as const, at: now, by }], createdAt: now, updatedAt: now };
}

export type AcceptResult = { status: "enrolled" | "accepted" | "waitlisted"; redirectUrl: string | null };

/**
 * The seat is taken with one conditional update on the programme's counter,
 * inside the same transaction as the application's change: with 1 seat left
 * and 5 people accepting at once, exactly one gets it; the rest are waitlisted.
 * A free programme enrols at once; a paid one holds the seat until payment.
 */
export const acceptOfferDefinition = {
  name: "internships.accept",
  access: { kind: "authenticated" },
  input: applicationIdInput,
  rateLimit: { limit: 20, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    await assertGuardianConsent(user, ctx.deps);
    const application = await InternApplicationModel.findOne({ _id: input.applicationId, studentId: user.id }).lean<InternApplicationRecord>();
    if (!application) throw new AppError("NOT_FOUND", "Application not found.");
    const now = ctx.deps.clock.now();
    if (application.status !== "offered") throw new AppError("INVALID_STATE", "There's no open offer on this application.");
    if (!application.offerExpiresAt || application.offerExpiresAt.getTime() <= now.getTime()) throw new AppError("INVALID_STATE", "This offer has expired.");
    const programme = await ProgrammeModel.findById(application.programmeId).lean<ProgrammeRecord>();
    if (!programme) throw new AppError("NOT_FOUND", "Programme not found.");

    const result = await withTransaction(async (session): Promise<AcceptResult> => {
      const seat = await ProgrammeModel.updateOne({ _id: programme._id, status: op({ $in: ["published", "in_progress"] as ProgrammeStatus[] }), seatsTaken: op({ $lt: programme.seats }) }, { $inc: { seatsTaken: 1 } }, { session });
      if (seat.modifiedCount === 0) {
        const waitlisted = await InternApplicationModel.updateOne(
          { _id: application._id, status: "offered" },
          { $set: { status: "waitlisted", offerExpiresAt: null, updatedAt: now }, $push: { history: { status: "waitlisted", at: now, by: "system", reason: "no_seats" } } },
          { session },
        );
        if (waitlisted.modifiedCount === 0) throw new AppError("INVALID_STATE", "This offer just changed. Reload and try again.");
        return { status: "waitlisted", redirectUrl: null };
      }
      const status = programme.fee ? "accepted" : "enrolled";
      const moved = await InternApplicationModel.updateOne(
        { _id: application._id, status: "offered" },
        { $set: { status, updatedAt: now }, $push: { history: { status, at: now, by: user.id } } },
        { session },
      );
      if (moved.modifiedCount === 0) throw new AppError("INVALID_STATE", "This offer just changed. Reload and try again.");
      if (!programme.fee) {
        await EnrolmentModel.create([enrolmentFor(application, now, user.id)], { session });
        return { status: "enrolled", redirectUrl: null };
      }
      const order = await createOrder(
        {
          payerId: user.id,
          beneficiaryId: user.id,
          productId: await internshipProductId(now, session),
          currency: programme.fee.currency,
          couponCode: null,
          idempotencyKey: `vint-${application._id}`,
          context: { kind: "internship", applicationId: application._id },
          priceOverride: { amountMinor: programme.fee.amountMinor, currency: programme.fee.currency, label: programme.title },
        },
        ctx.deps,
        session,
      );
      await InternApplicationModel.updateOne({ _id: application._id }, { $set: { orderId: order.orderId } }, { session });
      return { status: "accepted", redirectUrl: order.redirectUrl };
    });
    await recordAudit({ actor: actorOf(user), action: `internships.offer_${result.status}`, targetType: "internApplication", targetId: application._id, meta: ctx.meta });
    return result;
  },
} satisfies GuardDefinition<typeof applicationIdInput, AcceptResult>;

/** Step 5: the seat is confirmed only by the payment webhook. */
export const internshipContextHandler: ContextHandler = {
  onPaid: async (order, now, session) => {
    if (order.context?.kind !== "internship") return;
    const application = await InternApplicationModel.findOneAndUpdate(
      { _id: order.context.applicationId, status: "accepted" },
      { $set: { status: "enrolled", updatedAt: now }, $push: { history: { status: "enrolled", at: now, by: "payments" } } },
      { session, returnDocument: "after" },
    ).lean<InternApplicationRecord>();
    if (application && !(await EnrolmentModel.exists({ _id: application._id }).session(session))) await EnrolmentModel.create([enrolmentFor(application, now, "payments")], { session });
  },
  onCancelled: async (order, now, session) => {
    if (order.context?.kind !== "internship") return;
    const application = await InternApplicationModel.findOneAndUpdate(
      { _id: order.context.applicationId, status: "accepted" },
      { $set: { status: "expired", updatedAt: now }, $push: { history: { status: "expired", at: now, by: "payments", reason: "payment_not_completed" } } },
      { session },
    ).lean<InternApplicationRecord>();
    if (application) await releaseSeat(application.programmeId, session);
  },
  onRefunded: async (order, now, session) => {
    if (order.context?.kind !== "internship") return;
    const enrolment = await EnrolmentModel.findOneAndUpdate(
      { _id: order.context.applicationId, status: op({ $in: ["enrolled", "active"] as EnrolmentStatus[] }) },
      { $set: { status: "withdrawn", statusReason: "Refunded", updatedAt: now }, $push: { history: { status: "withdrawn", at: now, by: "payments", reason: "refunded" } } },
      { session },
    ).lean<EnrolmentRecord>();
    if (enrolment) await releaseSeat(enrolment.programmeId, session);
  },
};

/** Offers not answered in time expire (state machine: offered → expired). */
export async function expireOffers(now: Date): Promise<number> {
  const result = await InternApplicationModel.updateMany(
    { status: "offered", offerExpiresAt: op({ $lte: now }) },
    { $set: { status: "expired", updatedAt: now }, $push: { history: { status: "expired", at: now, by: "system" } } },
  );
  return result.modifiedCount;
}

// ─── Reading ───────────────────────────────────────────────────────────────

export type StudentApplication = { id: string; programmeId: string; programmeTitle: string; status: InternApplicationStatus; offerExpiresAt: string | null; fee: ProgrammeRecord["fee"]; createdAt: string };

export async function listOwnApplications(studentId: string): Promise<StudentApplication[]> {
  const applications = await InternApplicationModel.find({ studentId }).sort({ createdAt: -1 }).lean<InternApplicationRecord[]>();
  const programmes = await ProgrammeModel.find({ _id: op({ $in: applications.map((application) => application.programmeId) }) }, { title: 1, fee: 1 }).lean();
  return applications.map((application) => {
    const programme = programmes.find((candidate) => candidate._id === application.programmeId);
    return { id: application._id, programmeId: application.programmeId, programmeTitle: programme?.title ?? "", status: application.status, offerExpiresAt: application.offerExpiresAt?.toISOString() ?? null, fee: programme?.fee ?? null, createdAt: application.createdAt.toISOString() };
  });
}

/** VINT-04: contact details are only shown from the offer stage on. */
/** `under18` is true when the applicant is a minor, or their age isn't on file (VINT-11). */
export type ApplicantView = { id: string; studentName: string; email: string | null; phone: string | null; under18: boolean; statement: string; answers: string[]; cvDocumentId: string | null; status: InternApplicationStatus; createdAt: string };

const CONTACT_FROM: InternApplicationStatus[] = ["offered", "accepted", "enrolled"];

/**
 * VINT-04: contact details only from the offer. VINT-11, QA bug #28: never a
 * minor's personal email or phone (contact stays on the platform). An unknown
 * age counts as under 18. Ages use the app clock, so pass `clock.now()`.
 */
export async function listApplicants(user: SessionUser, programmeId: string, now: Date): Promise<ApplicantView[] | null> {
  const programme = await ProgrammeModel.findById(programmeId, { orgId: 1 }).lean();
  if (!programme || !(await canActForOrg(user, programme.orgId))) return null;
  const applications = await InternApplicationModel.find({ programmeId }).sort({ createdAt: 1 }).lean<InternApplicationRecord[]>();
  const ids = applications.map((application) => application.studentId);
  const [users, profiles] = await Promise.all([UserModel.find({ _id: op({ $in: ids }) }, { name: 1, email: 1, dateOfBirth: 1 }).lean(), ProfileModel.find({ _id: op({ $in: ids }) }, { phone: 1 }).lean()]);
  return applications.map((application) => {
    const student = users.find((candidate) => candidate._id === application.studentId);
    const age = ageOn(student?.dateOfBirth, now);
    const under18 = age === null || age < 18;
    const contact = CONTACT_FROM.includes(application.status) && !under18;
    return {
      id: application._id,
      studentName: student?.name ?? "Deleted user",
      email: contact ? (student?.email ?? null) : null,
      phone: contact ? (profiles.find((profile) => profile._id === application.studentId)?.phone ?? null) : null,
      under18,
      statement: application.statement,
      answers: application.answers,
      cvDocumentId: application.cvDocumentId,
      status: application.status,
      createdAt: application.createdAt.toISOString(),
    };
  });
}
