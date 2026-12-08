import "server-only";

import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { performRefund } from "@/features/payments/server/refunds";
import { OrderModel } from "@/features/payments/server/payment.model";
import { getSetting } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { HOUR_MS } from "@/lib/time/clock";

import { DELIVERABLES, type EnrolmentStatus, FIELD_KEYS, FIELDS, type InternApplicationStatus, LIMITS, PARTNER_STATUSES, type PartnerStatus, PLATFORM_AGREEMENT_VERSION, type ProgrammeStatus, PUBLIC_RATING_MIN, SAFEGUARDING_VERSION } from "../constants";
import { canActForOrg, isManager, managedProgramme, orgOf, programmeEndDate, signedIn, todayIn } from "./access";
import { EnrolmentModel, InternApplicationModel, type InternApplicationRecord, type PartnerOrgRecord, PartnerOrgModel, type ProgrammeRecord, ProgrammeModel } from "./internship.model";

// ─── Partners (SRD 4.11 step 1, VINT-01) ───────────────────────────────────

function hostOf(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
}

/** VINT-01: the contact's email domain is the website's domain (or a subdomain of it). */
export function emailMatchesWebsite(email: string, website: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  const site = hostOf(website);
  return domain === site || domain.endsWith(`.${site}`) || site.endsWith(`.${domain}`);
}

const httpsUrl = z.string().trim().max(300).url("Enter a full web address").refine((value) => value.startsWith("https://"), "Use an https:// address");

export const registerPartnerInput = z.object({
  legalName: z.string().trim().min(2).max(200),
  website: httpsUrl,
  registrationNumber: z.string().trim().min(2).max(60),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use a two-letter country code"),
  contactName: z.string().trim().min(2).max(120),
  contactEmail: z.email().trim().toLowerCase().max(200),
  /** The platform agreement, stored with its version and time. */
  acceptAgreement: z.literal(true, "You need to accept the partner agreement."),
});

export const registerPartnerDefinition = {
  name: "internships.partner-register",
  access: { kind: "authenticated" },
  input: registerPartnerInput,
  rateLimit: { limit: 5, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (user.role !== "partner") throw new AppError("FORBIDDEN", "Only partner accounts can register an organisation.");
    if (await orgOf(user)) throw new AppError("INVALID_STATE", "Your account already belongs to an organisation.");
    const now = ctx.deps.clock.now();
    const fields = { legalName: input.legalName, website: input.website, registrationNumber: input.registrationNumber, country: input.country, contactName: input.contactName, contactEmail: input.contactEmail };
    const [org] = await PartnerOrgModel.create([
      {
        ...fields,
        memberIds: [user.id],
        status: "applied",
        domainOverrideReason: null,
        agreement: { version: PLATFORM_AGREEMENT_VERSION, acceptedAt: now, acceptedBy: user.id },
        safeguarding: [],
        history: [{ status: "applied", at: now, by: user.id }],
        createdAt: now,
        updatedAt: now,
      },
    ]);
    if (!org) throw new Error("Partner not created");
    await recordAudit({ actor: actorOf(user), action: "internships.partner_registered", targetType: "partnerOrg", targetId: org._id, meta: ctx.meta, after: fields });
    return { orgId: org._id };
  },
} satisfies GuardDefinition<typeof registerPartnerInput, { orgId: string }>;

const PARTNER_MOVES: Record<string, { from: PartnerStatus[]; to: PartnerStatus }> = {
  review: { from: ["applied"], to: "under_review" },
  approve: { from: ["applied", "under_review"], to: "approved" },
  reject: { from: ["applied", "under_review"], to: "rejected" },
  suspend: { from: ["approved"], to: "suspended" },
  reinstate: { from: ["suspended"], to: "approved" },
};

export const reviewPartnerInput = z.object({
  orgId: z.uuid(),
  action: z.enum(["review", "approve", "reject", "suspend", "reinstate"]),
  /** Approve although the contact email doesn't match the website (VINT-01). */
  overrideDomain: z.boolean().default(false),
  reason: z.string().trim().max(1000).default(""),
});

/** Programme managers verify partners (email domain, website, video call) and approve them. */
export const reviewPartnerDefinition = {
  name: "internships.partner-review",
  access: { kind: "permission", permission: "internship:manage" },
  input: reviewPartnerInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const org = await PartnerOrgModel.findById(input.orgId).lean<PartnerOrgRecord>();
    if (!org) throw new AppError("NOT_FOUND", "Partner not found.");
    const move = PARTNER_MOVES[input.action]!;
    if (!move.from.includes(org.status)) throw new AppError("INVALID_STATE", `A partner that is ${org.status.replace("_", " ")} can't be moved that way.`);
    let overrideReason: string | null = org.domainOverrideReason;
    if (input.action === "approve" && !emailMatchesWebsite(org.contactEmail, org.website)) {
      if (!input.overrideDomain) throw new AppError("BUSINESS_RULE_VIOLATION", "The contact email doesn't match the website. Approve with an override and a reason.", [{ field: "overrideDomain", code: "domain_mismatch", message: "Email domain and website differ." }]);
      if (input.reason.length < 10) throw new AppError("BUSINESS_RULE_VIOLATION", "An override needs a reason.", [{ field: "reason", code: "reason_required", message: "Say why (at least 10 characters)." }]);
      overrideReason = input.reason;
    }
    if (["reject", "suspend"].includes(input.action) && input.reason.length < 3) throw new AppError("BUSINESS_RULE_VIOLATION", "Give a reason.", [{ field: "reason", code: "reason_required", message: "Give a reason." }]);
    const now = ctx.deps.clock.now();
    const updated = await PartnerOrgModel.updateOne(
      { _id: org._id, status: op({ $in: move.from }) },
      { $set: { status: move.to, domainOverrideReason: overrideReason, updatedAt: now }, $push: { history: { status: move.to, at: now, by: user.id, reason: input.reason || null } } },
    );
    if (updated.modifiedCount === 0) throw new AppError("INVALID_STATE", "Someone else changed this partner. Reload and try again.");
    await recordAudit({ actor: actorOf(user), action: `internships.partner_${move.to}`, targetType: "partnerOrg", targetId: org._id, meta: ctx.meta, before: { status: org.status }, after: { status: move.to, reason: input.reason || null } });
    return { status: move.to };
  },
} satisfies GuardDefinition<typeof reviewPartnerInput, { status: PartnerStatus }>;

const memberInput = z.object({ orgId: z.uuid(), email: z.email().trim().toLowerCase() });

/** Adds a partner-role account (e.g. a supervisor) to an organisation. */
export const addPartnerMemberDefinition = {
  name: "internships.partner-add-member",
  access: { kind: "authenticated" },
  input: memberInput,
  rateLimit: { limit: 30, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (!(await canActForOrg(user, input.orgId))) throw new AppError("NOT_FOUND", "Partner not found.");
    const member = await UserModel.findOne({ email: input.email }, { _id: 1, role: 1 }).lean();
    if (!member || member.role !== "partner") throw new AppError("NOT_FOUND", "No partner account has that email. Ask an Admin to create one.");
    if (await PartnerOrgModel.exists({ memberIds: member._id, _id: op({ $ne: input.orgId }) })) throw new AppError("INVALID_STATE", "That person already belongs to another organisation.");
    await PartnerOrgModel.updateOne({ _id: input.orgId }, { $addToSet: { memberIds: member._id }, $set: { updatedAt: ctx.deps.clock.now() } });
    await recordAudit({ actor: actorOf(user), action: "internships.partner_member_added", targetType: "partnerOrg", targetId: input.orgId, meta: ctx.meta, after: { memberId: member._id } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof memberInput, { ok: true }>;

const noInput = z.object({});

/** VINT-11: each supervisor accepts the safeguarding code. */
export const acceptSafeguardingDefinition = {
  name: "internships.safeguarding-accept",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = signedIn(ctx.user);
    const org = await orgOf(user);
    if (!org) throw new AppError("FORBIDDEN", "Only partner supervisors accept the safeguarding code.");
    const now = ctx.deps.clock.now();
    await PartnerOrgModel.updateOne({ _id: org._id }, { $pull: { safeguarding: { userId: user.id } } });
    await PartnerOrgModel.updateOne({ _id: org._id }, { $push: { safeguarding: { userId: user.id, version: SAFEGUARDING_VERSION, acceptedAt: now } }, $set: { updatedAt: now } });
    await recordAudit({ actor: actorOf(user), action: "internships.safeguarding_accepted", targetType: "partnerOrg", targetId: org._id, meta: ctx.meta, after: { version: SAFEGUARDING_VERSION } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof noInput, { ok: true }>;

export function hasSafeguarding(org: Pick<PartnerOrgRecord, "safeguarding">, userId: string): boolean {
  return org.safeguarding.some((entry) => entry.userId === userId && entry.version === SAFEGUARDING_VERSION);
}

export type OrgSupervisor = { id: string; name: string; role: "lead" | "supervisor"; safeguarded: boolean };

/**
 * QA #40: the organisation's current supervisors for its own dashboard. The caller passes the org
 * it already resolved for the signed-in partner (orgOf), so one partner never sees another's.
 * "Lead" is the member who registered the organisation (memberIds[0]); suspended, deactivated or
 * deleted accounts are left out. Names only: no emails.
 */
export async function listOrgSupervisors(org: Pick<PartnerOrgRecord, "memberIds" | "safeguarding">): Promise<OrgSupervisor[]> {
  const users = await UserModel.find({ _id: op({ $in: org.memberIds }), role: "partner", status: "active" }, { _id: 1, name: 1 }).lean();
  const names = new Map(users.map((member) => [member._id, member.name]));
  return org.memberIds.flatMap((id, index) => {
    const name = names.get(id);
    return name === undefined ? [] : [{ id, name, role: index === 0 ? ("lead" as const) : ("supervisor" as const), safeguarded: hasSafeguarding(org, id) }];
  });
}

export async function listPartners(status?: PartnerStatus): Promise<PartnerOrgRecord[]> {
  return PartnerOrgModel.find(status && (PARTNER_STATUSES as readonly string[]).includes(status) ? { status } : {})
    .sort({ createdAt: -1 })
    .limit(300)
    .lean<PartnerOrgRecord[]>();
}

// ─── Programmes (step 2, VINT-02) ──────────────────────────────────────────

const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-15");
const key = z.string().trim().regex(/^[a-z0-9-]{1,40}$/, "Use lowercase letters, numbers and dashes");

const taskInput = z.object({
  key,
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(3000).default(""),
  dueDate: isoDate,
  deliverable: z.enum(DELIVERABLES),
  rubric: z.string().trim().max(3000).default(""),
  required: z.boolean().default(true),
});

/** VINT-02: each broken rule answers with its own field and code. */
export const programmeInput = z
  .object({
    programmeId: z.uuid().optional(),
    orgId: z.uuid().optional(),
    title: z.string().trim().min(3).max(200),
    field: z.enum(FIELD_KEYS),
    description: z.string().trim().min(20).max(10_000),
    outcomes: z.array(z.string().trim().min(3).max(300)).max(15),
    eligibility: z.object({ minAge: z.number().int().min(13).max(99).nullable().default(null), levels: z.array(z.string().trim().max(40)).max(10).default([]), skills: z.array(z.string().trim().max(80)).max(20).default([]) }),
    weeklyHours: z.number().int(),
    durationWeeks: z.number().int(),
    seats: z.number().int(),
    startDate: isoDate,
    deadline: isoDate,
    fee: z.object({ amountMinor: z.number().int().min(1).max(100_000_000), currency: z.enum(["PKR", "USD", "GBP"]) }).nullable().default(null),
    attendancePercent: z.number().int().min(0).max(100).optional(),
    milestones: z.array(z.object({ key, title: z.string().trim().min(2).max(200), week: z.number().int().min(1).max(26), tasks: z.array(taskInput).max(20) })).max(26),
    screeningQuestions: z.array(z.string().trim().min(5).max(500)).max(5).default([]),
    supervisorIds: z.array(z.string().trim().max(64)).max(10).default([]),
  })
  .superRefine((value, ctx) => {
    const issue = (path: (string | number)[], code: string, message: string) => ctx.addIssue({ code: "custom", path, message, params: { code } });
    if (value.durationWeeks < LIMITS.minWeeks || value.durationWeeks > LIMITS.maxWeeks) issue(["durationWeeks"], "duration_out_of_range", `Between ${LIMITS.minWeeks} and ${LIMITS.maxWeeks} weeks.`);
    if (value.weeklyHours < LIMITS.minHours || value.weeklyHours > LIMITS.maxHours) issue(["weeklyHours"], "hours_out_of_range", `Between ${LIMITS.minHours} and ${LIMITS.maxHours} hours a week.`);
    if (value.seats < LIMITS.minSeats || value.seats > LIMITS.maxSeats) issue(["seats"], "seats_out_of_range", `Between ${LIMITS.minSeats} and ${LIMITS.maxSeats} seats.`);
    if (value.deadline >= value.startDate) issue(["deadline"], "deadline_after_start", "The application deadline must be before the start date.");
    if (value.outcomes.length === 0) issue(["outcomes"], "outcomes_required", "Add at least one learning outcome.");
    if (value.milestones.length === 0 || !value.milestones.some((milestone) => milestone.tasks.length > 0)) issue(["milestones"], "milestone_task_required", "Add at least one milestone with at least one task.");
    const keys = value.milestones.flatMap((milestone) => milestone.tasks.map((task) => task.key));
    if (new Set(keys).size !== keys.length) issue(["milestones"], "duplicate_task_key", "Each task needs its own key.");
  });

export const saveProgrammeDefinition = {
  name: "internships.programme-save",
  access: { kind: "authenticated" },
  input: programmeInput,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    const { programmeId, orgId: requestedOrg, attendancePercent, ...fields } = input;
    if (programmeId) {
      const programme = await managedProgramme(user, programmeId);
      const editable: ProgrammeStatus[] = isManager(user) ? ["draft", "in_review", "published"] : ["draft", "in_review"];
      if (!editable.includes(programme.status)) throw new AppError("INVALID_STATE", "This programme can't be changed any more.");
      if (fields.seats < programme.seatsTaken) throw new AppError("BUSINESS_RULE_VIOLATION", "Seats can't go below the places already taken.", [{ field: "seats", code: "below_taken", message: `${programme.seatsTaken} places are taken.` }]);
      // A partner's change sends the programme back for review.
      const status: ProgrammeStatus = programme.status === "published" ? "published" : "draft";
      await ProgrammeModel.updateOne({ _id: programme._id }, { $set: { ...fields, ...(attendancePercent !== undefined ? { attendancePercent } : {}), status, updatedAt: now } });
      await recordAudit({ actor: actorOf(user), action: "internships.programme_updated", targetType: "programme", targetId: programme._id, meta: ctx.meta, after: { title: fields.title, seats: fields.seats } });
      return { programmeId: programme._id };
    }
    const org = isManager(user) && requestedOrg ? await PartnerOrgModel.findById(requestedOrg).lean<PartnerOrgRecord>() : await orgOf(user);
    if (!org) throw new AppError("FORBIDDEN", "Programmes belong to a partner organisation.");
    if (["rejected", "suspended"].includes(org.status)) throw new AppError("FORBIDDEN", "This partner can't create programmes.");
    if (fields.startDate <= todayIn(now)) throw new AppError("VALIDATION_FAILED", "The start date must be in the future.", [{ field: "startDate", code: "start_in_past", message: "Pick a future start date." }]);
    const supervisors = fields.supervisorIds.filter((id) => org.memberIds.includes(id));
    const [created] = await ProgrammeModel.create([
      {
        ...fields,
        supervisorIds: supervisors.length > 0 ? supervisors : user.role === "partner" ? [user.id] : [],
        orgId: org._id,
        seatsTaken: 0,
        attendancePercent: attendancePercent ?? (await getSetting("internships.attendancePercent")),
        status: "draft",
        history: [{ status: "draft", at: now, by: user.id }],
        ratingCount: 0,
        ratingTotal: 0,
        createdBy: user.id,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    if (!created) throw new Error("Programme not created");
    await recordAudit({ actor: actorOf(user), action: "internships.programme_created", targetType: "programme", targetId: created._id, meta: ctx.meta, after: { orgId: org._id, title: fields.title } });
    return { programmeId: created._id };
  },
} satisfies GuardDefinition<typeof programmeInput, { programmeId: string }>;

async function moveProgramme(programmeId: string, from: ProgrammeStatus[], to: ProgrammeStatus, by: string, now: Date, reason: string | null = null): Promise<boolean> {
  const updated = await ProgrammeModel.updateOne(
    { _id: programmeId, status: op({ $in: from }) },
    { $set: { status: to, updatedAt: now }, $push: { history: { status: to, at: now, by, reason } } },
  );
  return updated.modifiedCount === 1;
}

const programmeIdInput = z.object({ programmeId: z.uuid() });

export const submitProgrammeDefinition = {
  name: "internships.programme-submit",
  access: { kind: "authenticated" },
  input: programmeIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const programme = await managedProgramme(user, input.programmeId);
    if (!(await moveProgramme(programme._id, ["draft"], "in_review", user.id, ctx.deps.clock.now()))) throw new AppError("INVALID_STATE", "Only a draft can be sent for review.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof programmeIdInput, { ok: true }>;

/**
 * VINT-01: a programme manager publishes, and only for an approved partner.
 * A partner calling this (or a manager for an unapproved partner) gets 403.
 */
export const publishProgrammeDefinition = {
  name: "internships.programme-publish",
  access: { kind: "authenticated" },
  input: programmeIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const programme = await managedProgramme(user, input.programmeId);
    if (!isManager(user)) throw new AppError("FORBIDDEN", "A programme manager reviews and publishes programmes.");
    const org = await PartnerOrgModel.findById(programme.orgId, { status: 1 }).lean();
    if (org?.status !== "approved") throw new AppError("FORBIDDEN", "The partner must be approved before its programmes are published.");
    const now = ctx.deps.clock.now();
    if (programme.deadline < todayIn(now)) throw new AppError("BUSINESS_RULE_VIOLATION", "The application deadline has passed. Change the dates first.", [{ field: "deadline", code: "deadline_passed", message: "Deadline passed." }]);
    if (!(await moveProgramme(programme._id, ["draft", "in_review"], "published", user.id, now))) throw new AppError("INVALID_STATE", "This programme can't be published from its current state.");
    await recordAudit({ actor: actorOf(user), action: "internships.programme_published", targetType: "programme", targetId: programme._id, meta: ctx.meta });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof programmeIdInput, { ok: true }>;

const cancelInput = z.object({ programmeId: z.uuid(), reason: z.string().trim().min(5).max(1000) });

/** published → cancelled: every applicant is told and paid places are refunded. */
export const cancelProgrammeDefinition = {
  name: "internships.programme-cancel",
  access: { kind: "permission", permission: "internship:manage" },
  input: cancelInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const programme = await managedProgramme(user, input.programmeId);
    const now = ctx.deps.clock.now();
    if (!(await moveProgramme(programme._id, ["draft", "in_review", "published"], "cancelled", user.id, now, input.reason))) throw new AppError("INVALID_STATE", "Only a programme that hasn't started can be cancelled.");
    const applications = await InternApplicationModel.find({ programmeId: programme._id }).lean<InternApplicationRecord[]>();
    let refunds = 0;
    for (const application of applications) {
      if (application.orderId) {
        const order = await OrderModel.findById(application.orderId).lean();
        if (order && ["paid", "partially_refunded"].includes(order.status)) {
          await performRefund({ orderId: order._id, amountMinor: order.totalMinor - order.refundedMinor, reason: `Programme cancelled: ${input.reason}`, revokeAccess: true, actor: actorOf(user), refundedBy: user.id, meta: ctx.meta }, ctx.deps);
          refunds += 1;
        }
      }
    }
    const open: InternApplicationStatus[] = ["submitted", "shortlisted", "interview", "offered", "accepted", "enrolled", "waitlisted"];
    await InternApplicationModel.updateMany(
      { programmeId: programme._id, status: op({ $in: open }) },
      { $set: { status: "withdrawn", updatedAt: now }, $push: { history: { status: "withdrawn", at: now, by: user.id, reason: "programme_cancelled" } } },
    );
    await EnrolmentModel.updateMany({ programmeId: programme._id, status: op({ $in: ["enrolled", "active"] as EnrolmentStatus[] }) }, { $set: { status: "withdrawn", statusReason: "Programme cancelled", updatedAt: now } });
    await recordAudit({ actor: actorOf(user), action: "internships.programme_cancelled", targetType: "programme", targetId: programme._id, meta: ctx.meta, after: { reason: input.reason, refunds } });
    const deps = ctx.deps;
    ctx.defer(async () => {
      const ids: string[] = [];
      for (const application of applications) ids.push(...(await notify(application.studentId, "internship.update", { programme: programme.title, message: `This programme has been cancelled. ${application.orderId ? "Your payment is being refunded." : ""}`.trim() }, deps)).deliveryIds);
      await sendQueuedEmails(ids, deps);
    });
    return { refunds };
  },
} satisfies GuardDefinition<typeof cancelInput, { refunds: number }>;

const completeInput = z.object({ programmeId: z.uuid() });

/** in_progress → completed; interns without a certificate become incomplete. */
export const completeProgrammeDefinition = {
  name: "internships.programme-complete",
  access: { kind: "permission", permission: "internship:manage" },
  input: completeInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const programme = await managedProgramme(user, input.programmeId);
    const now = ctx.deps.clock.now();
    if (!(await moveProgramme(programme._id, ["in_progress"], "completed", user.id, now))) throw new AppError("INVALID_STATE", "Only a running programme can be completed.");
    await EnrolmentModel.updateMany(
      { programmeId: programme._id, status: op({ $in: ["enrolled", "active"] as EnrolmentStatus[] }) },
      { $set: { status: "incomplete", updatedAt: now }, $push: { history: { status: "incomplete", at: now, by: user.id, reason: "programme_completed" } } },
    );
    await recordAudit({ actor: actorOf(user), action: "internships.programme_completed", targetType: "programme", targetId: programme._id, meta: ctx.meta });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof completeInput, { ok: true }>;

// ─── Reading ───────────────────────────────────────────────────────────────

/** What students see: no supervisor ids, partner internals or history. */
export type PublicProgramme = {
  id: string;
  title: string;
  field: string;
  fieldLabel: string;
  partnerName: string;
  description: string;
  outcomes: string[];
  eligibility: ProgrammeRecord["eligibility"];
  weeklyHours: number;
  durationWeeks: number;
  seatsLeft: number;
  startDate: string;
  endDate: string;
  deadline: string;
  fee: ProgrammeRecord["fee"];
  milestones: { title: string; week: number; tasks: { title: string; deliverable: string; dueDate: string }[] }[];
  screeningQuestions: string[];
  /** VINT-10: shown only with 5 or more ratings. */
  rating: number | null;
};

export function toPublicProgramme(programme: ProgrammeRecord, partnerName: string): PublicProgramme {
  return {
    id: programme._id,
    title: programme.title,
    field: programme.field,
    fieldLabel: FIELDS[programme.field],
    partnerName,
    description: programme.description,
    outcomes: [...programme.outcomes],
    eligibility: { minAge: programme.eligibility.minAge, levels: [...programme.eligibility.levels], skills: [...programme.eligibility.skills] },
    weeklyHours: programme.weeklyHours,
    durationWeeks: programme.durationWeeks,
    seatsLeft: Math.max(0, programme.seats - programme.seatsTaken),
    startDate: programme.startDate,
    endDate: programmeEndDate(programme),
    deadline: programme.deadline,
    fee: programme.fee ? { ...programme.fee } : null,
    milestones: programme.milestones.map((milestone) => ({ title: milestone.title, week: milestone.week, tasks: milestone.tasks.map((task) => ({ title: task.title, deliverable: task.deliverable, dueDate: task.dueDate })) })),
    screeningQuestions: [...programme.screeningQuestions],
    rating: programme.ratingCount >= PUBLIC_RATING_MIN ? Math.round((programme.ratingTotal / programme.ratingCount) * 10) / 10 : null,
  };
}

async function partnerNames(orgIds: readonly string[]): Promise<Map<string, string>> {
  const orgs = await PartnerOrgModel.find({ _id: op({ $in: [...new Set(orgIds)] }) }, { legalName: 1 }).lean();
  return new Map(orgs.map((org) => [org._id, org.legalName]));
}

export const browseInput = z.object({ field: z.enum(FIELD_KEYS).optional(), maxWeeks: z.coerce.number().int().min(1).max(26).optional(), startsAfter: isoDate.optional() });

/** Published programmes still open for applications, filtered by field, duration and start date. */
export async function browseProgrammes(filter: z.output<typeof browseInput>, now: Date): Promise<PublicProgramme[]> {
  const query: Record<string, unknown> = { status: "published", deadline: op({ $gte: todayIn(now) }) };
  if (filter.field) query.field = filter.field;
  if (filter.maxWeeks) query.durationWeeks = op({ $lte: filter.maxWeeks });
  if (filter.startsAfter) query.startDate = op({ $gte: filter.startsAfter });
  const programmes = await ProgrammeModel.find(query).sort({ startDate: 1 }).limit(100).lean<ProgrammeRecord[]>();
  const names = await partnerNames(programmes.map((programme) => programme.orgId));
  return programmes.map((programme) => toPublicProgramme(programme, names.get(programme.orgId) ?? ""));
}

export async function getPublicProgramme(programmeId: string): Promise<PublicProgramme | null> {
  if (!z.uuid().safeParse(programmeId).success) return null;
  const programme = await ProgrammeModel.findOne({ _id: programmeId, status: op({ $in: ["published", "in_progress", "completed"] as ProgrammeStatus[] }) }).lean<ProgrammeRecord>();
  if (!programme) return null;
  return toPublicProgramme(programme, (await partnerNames([programme.orgId])).get(programme.orgId) ?? "");
}

/** Programmes a partner (their own organisation's) or a manager (all) can manage. */
export async function listManagedProgrammes(user: { id: string; role: string; permissions: ReadonlySet<string> }): Promise<(ProgrammeRecord & { partnerName: string })[]> {
  let filter: Record<string, unknown> = {};
  if (!user.permissions.has("internship:manage")) {
    const org = await PartnerOrgModel.findOne({ memberIds: user.id }, { _id: 1 }).lean();
    if (!org) return [];
    filter = { orgId: org._id };
  }
  const programmes = await ProgrammeModel.find(filter).sort({ createdAt: -1 }).limit(300).lean<ProgrammeRecord[]>();
  const names = await partnerNames(programmes.map((programme) => programme.orgId));
  return programmes.map((programme) => ({ ...programme, partnerName: names.get(programme.orgId) ?? "" }));
}
