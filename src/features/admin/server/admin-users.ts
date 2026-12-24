import "server-only";

import mongoose from "mongoose";
import { z } from "zod";

import { BookingModel } from "@/features/bookings/server/booking.model";
import { DocumentModel } from "@/features/document-vault/server/document.model";
import { OrderModel } from "@/features/payments/server/payment.model";
import { AccountDeletionModel } from "@/features/profiles/server/privacy.model";
import { ProfileModel } from "@/features/profiles/server/profile.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";
import { revokeSessions } from "@/lib/auth/revoked-sessions";
import { ACCOUNT_STATUSES, type AccountStatus, ADULT_AGE, MENTOR_JOBS, type MentorJob, UserModel, type UserRecord } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { ROLES, type Role } from "@/lib/permissions/roles";
import { ageOn } from "@/lib/time/age";

/** Escapes text for a "contains" search, so input can't act as a regular expression. */
function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * under18 uses the same age rule as sign-up (ADULT_AGE, ageOn) on the app clock; the date of birth
 * itself isn't sent to the page. parentNames: parents whose link is accepted (admin users list).
 */
export type AdminUserRow = { id: string; name: string; email: string; role: Role; status: AccountStatus; createdAt: string; under18: boolean; parentNames: string[] };

/** Admin users list: true when a date of birth is on file and the person is under 18 today. */
export function isUnder18(dateOfBirth: string | null | undefined, now: Date): boolean {
  return Boolean(dateOfBirth) && ageOn(dateOfBirth!, now) < ADULT_AGE;
}

const toRow = (user: UserRecord, now: Date, parentNames: string[] = []): AdminUserRow => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  status: user.status,
  createdAt: user.createdAt.toISOString(),
  under18: isUnder18(user.dateOfBirth, now),
  parentNames,
});

/** Accepted parents' names for each student id, in one query for the whole page of rows. */
async function parentNamesFor(studentIds: readonly string[]): Promise<Map<string, string[]>> {
  const byStudent = new Map<string, string[]>();
  if (studentIds.length === 0) return byStudent;
  const links = await GuardianLinkModel.find({ studentId: op({ $in: studentIds }), status: "accepted" }, { studentId: 1, guardianId: 1 }).lean();
  const parents = new Map((await UserModel.find({ _id: op({ $in: links.map((link) => link.guardianId) }) }, { name: 1 }).lean()).map((parent) => [parent._id, parent.name]));
  for (const link of links) {
    const name = parents.get(link.guardianId);
    if (name !== undefined) byStudent.set(link.studentId, [...(byStudent.get(link.studentId) ?? []), name]);
  }
  return byStudent;
}

/** ADM users: search by name or email, optionally by role and status. */
export async function searchUsers(input: { q?: string; role?: string; status?: string }, now: Date): Promise<AdminUserRow[]> {
  const filter: Record<string, unknown> = {};
  const q = (input.q ?? "").trim().slice(0, 100);
  if (q) {
    const pattern = op({ $regex: escapeRegex(q), $options: "i" });
    filter.$or = [{ email: pattern }, { name: pattern }];
  }
  if (input.role && (ROLES as readonly string[]).includes(input.role)) filter.role = input.role;
  if (input.status && (ACCOUNT_STATUSES as readonly string[]).includes(input.status)) filter.status = input.status;
  const users = await UserModel.find(filter).sort({ createdAt: -1 }).limit(100).lean<UserRecord[]>();
  const parents = await parentNamesFor(users.filter((user) => user.role === "student").map((user) => user._id));
  return users.map((user) => toRow(user, now, parents.get(user._id)));
}

export type AdminUserDetail = AdminUserRow & {
  countryCode: string | null;
  dateOfBirth: string | null;
  phone: string | null;
  hasTwoStep: boolean;
  /** Null unless this is a mentor. */
  mentorJobs: MentorJob[] | null;
  parents: { id: string; name: string; email: string }[];
  children: { id: string; name: string; email: string }[];
  counts: { orders: number; bookings: number; documents: number };
  deletion: { requestedAt: string; eraseAfter: string } | null;
};

export async function getUserForAdmin(userId: string, now: Date): Promise<AdminUserDetail | null> {
  const user = await UserModel.findById(userId).lean<UserRecord>();
  if (!user) return null;
  const [profile, links, mfa, orders, bookings, documents, deletion] = await Promise.all([
    ProfileModel.findById(userId, { phone: 1 }).lean(),
    GuardianLinkModel.find({ $or: [{ studentId: userId }, { guardianId: userId }], status: "accepted" }).lean(),
    mongoose.connection.collection<{ _id: string }>("mfaFactors").countDocuments({ _id: userId }, { limit: 1 }),
    OrderModel.countDocuments({ $or: [{ payerId: userId }, { beneficiaryId: userId }] }),
    BookingModel.countDocuments({ $or: [{ studentId: userId }, { mentorId: userId }] }),
    DocumentModel.countDocuments({ ownerId: userId }),
    AccountDeletionModel.findOne({ _id: userId, erasedAt: null }).lean(),
  ]);
  const relatedIds = links.map((link) => (link.studentId === userId ? link.guardianId : link.studentId));
  const related = new Map((await UserModel.find({ _id: op({ $in: relatedIds }) }, { name: 1, email: 1 }).lean()).map((person) => [person._id, person]));
  const person = (id: string) => ({ id, name: related.get(id)?.name ?? "", email: related.get(id)?.email ?? "" });
  const parents = links.filter((link) => link.studentId === userId).map((link) => person(link.guardianId));
  return {
    ...toRow(user, now, parents.map((parent) => parent.name)),
    countryCode: user.countryCode,
    dateOfBirth: user.dateOfBirth,
    phone: profile?.phone ?? null,
    hasTwoStep: mfa > 0,
    mentorJobs: user.role === "mentor" ? (user.mentorJobs ?? []) : null,
    parents,
    children: links.filter((link) => link.guardianId === userId).map((link) => person(link.studentId)),
    counts: { orders, bookings, documents },
    deletion: deletion ? { requestedAt: deletion.requestedAt.toISOString(), eraseAfter: deletion.eraseAfter.toISOString() } : null,
  };
}

/** Staff can't act on themselves here, and only a Super Admin acts on a Super Admin. */
async function targetFor(actor: { id: string; role: Role }, userId: string): Promise<UserRecord> {
  if (actor.id === userId) throw new AppError("FORBIDDEN", "You can't change your own account here.");
  const target = await UserModel.findById(userId).lean<UserRecord>();
  if (!target) throw new AppError("NOT_FOUND", "User not found.");
  if (target.role === "super_admin" && actor.role !== "super_admin") throw new AppError("FORBIDDEN", "Only a Super Admin can change a Super Admin.");
  return target;
}

const statusSchema = z.object({ userId: z.string().trim().min(1).max(64), status: z.enum(["suspended", "active"]), reason: z.string().trim().min(5, "Give a reason").max(500) });

/** ADM: suspend (signs the person out everywhere) or reactivate an account. */
export const setUserStatusDefinition = {
  name: "admin.user-status",
  access: { kind: "permission", permission: "account:manage" },
  input: statusSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const target = await targetFor(user, input.userId);
    const from: AccountStatus[] = input.status === "suspended" ? ["active", "pending_guardian_consent", "pending_profile"] : ["suspended"];
    const now = ctx.deps.clock.now();
    const updated = await UserModel.updateOne({ _id: target._id, status: op({ $in: from }) }, { $set: { status: input.status, updatedAt: now } });
    if (updated.modifiedCount === 0) throw new AppError("INVALID_STATE", `This account is ${target.status.replace(/_/g, " ")}.`);
    if (input.status === "suspended") await revokeSessions(target._id, "suspended", ctx.deps.clock);
    await recordAudit({ actor: actorOf(user), action: input.status === "suspended" ? "user.suspended" : "user.reactivated", targetType: "user", targetId: target._id, meta: ctx.meta, before: { status: target.status }, after: { status: input.status, reason: input.reason } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof statusSchema, { ok: true }>;

const roleSchema = z.object({ userId: z.string().trim().min(1).max(64), role: z.enum(ROLES) });

/** RBAC-03: only a Super Admin assigns roles. The person is signed out so the new role applies at once. */
export const changeRoleDefinition = {
  name: "admin.user-role",
  access: { kind: "permission", permission: "role:assign" },
  input: roleSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const target = await targetFor(user, input.userId);
    if (target.role === input.role) return { ok: true as const };
    await UserModel.updateOne({ _id: target._id }, { $set: { role: input.role, updatedAt: ctx.deps.clock.now() } });
    await revokeSessions(target._id, "role_change", ctx.deps.clock);
    await recordAudit({ actor: actorOf(user), action: "user.role_changed", targetType: "user", targetId: target._id, meta: ctx.meta, before: { role: target.role }, after: { role: input.role } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof roleSchema, { ok: true }>;

const mentorJobsSchema = z.object({ userId: z.string().trim().min(1).max(64), jobs: z.array(z.enum(MENTOR_JOBS)).max(MENTOR_JOBS.length) });

/** What a mentor does for us: counselling, internships or both. Internal, and changes no permission. */
export const setMentorJobsDefinition = {
  name: "admin.mentor-jobs",
  access: { kind: "permission", permission: "account:manage" },
  input: mentorJobsSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const target = await targetFor(user, input.userId);
    const jobs = MENTOR_JOBS.filter((job) => input.jobs.includes(job));
    const updated = await UserModel.updateOne({ _id: target._id, role: "mentor" }, { $set: { mentorJobs: jobs, updatedAt: ctx.deps.clock.now() } });
    if (updated.matchedCount === 0) throw new AppError("INVALID_STATE", "Only mentors have these jobs.");
    await recordAudit({ actor: actorOf(user), action: "user.mentor_jobs_changed", targetType: "user", targetId: target._id, meta: ctx.meta, before: { mentorJobs: target.mentorJobs ?? [] }, after: { mentorJobs: jobs } });
    return { jobs };
  },
} satisfies GuardDefinition<typeof mentorJobsSchema, { jobs: MentorJob[] }>;

const userIdSchema = z.object({ userId: z.string().trim().min(1).max(64) });

/** ADM: a Super Admin resets someone's two-step set-up (lost phone). They set it up again at next sign-in. */
export const resetTwoStepDefinition = {
  name: "admin.reset-mfa",
  access: { kind: "permission", permission: "role:assign" },
  input: userIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const target = await targetFor(user, input.userId);
    const removed = await mongoose.connection.collection<{ _id: string }>("mfaFactors").deleteOne({ _id: target._id });
    await revokeSessions(target._id, "mfa_reset", ctx.deps.clock);
    await recordAudit({ actor: actorOf(user), action: "user.mfa_reset", targetType: "user", targetId: target._id, meta: ctx.meta, after: { removed: removed.deletedCount > 0 } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof userIdSchema, { ok: true }>;
