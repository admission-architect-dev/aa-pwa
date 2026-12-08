import "server-only";

import { z } from "zod";

import { ProductModel } from "@/features/payments/server/payment.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { countryCodeSchema } from "@/lib/validation/common";
import { isValidTimeZone } from "@/lib/time/zoned";

import { SLOT_STEP_MINUTES } from "../slots";
import { OVERLAP_MESSAGE, overlappingWeekdays } from "../weekly-hours";
import { MentorProfileModel, type MentorProfileRecord, SessionTypeModel, type SessionTypeRecord } from "./booking.model";

const quarterHour = z
  .string()
  .regex(/^([01]\d|2[0-3]):(00|15|30|45)$|^24:00$/, "Use a time on the quarter hour, e.g. 09:00 or 13:30");

const weeklyRuleSchema = z
  .object({ weekday: z.coerce.number().int().min(0).max(6), start: quarterHour, end: quarterHour })
  .refine((rule) => rule.start < rule.end, { message: "The end must be after the start", path: ["end"] });

const mentorProfileSchema = z.object({
  headline: z.string().trim().max(120),
  bio: z.string().trim().max(3000),
  destinations: z.array(countryCodeSchema).max(10),
  timeZone: z.string().trim().refine(isValidTimeZone, "Choose a valid time zone"),
  // QA #17: the form blocks overlapping hours; the server refuses them too, with the same rule.
  weeklyRules: z
    .array(weeklyRuleSchema)
    .max(40)
    .refine((rules) => overlappingWeekdays(rules).size === 0, { message: OVERLAP_MESSAGE }),
});

async function ensureMentorProfile(userId: string, now: Date): Promise<void> {
  await MentorProfileModel.updateOne(
    { _id: userId },
    { $setOnInsert: { headline: "", bio: "", destinations: [], timeZone: "Asia/Karachi", weeklyRules: [], timeOff: [], listed: false, createdAt: now, updatedAt: now } },
    { upsert: true },
  );
}

/** SRD 4.4 step 1: a mentor sets their profile and weekly availability, in their own time zone. */
export const updateMentorProfileDefinition = {
  name: "bookings.mentor-profile",
  access: { kind: "permission", permission: "mentor:self" },
  input: mentorProfileSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    await ensureMentorProfile(user.id, now);
    await MentorProfileModel.updateOne({ _id: user.id }, { $set: { ...input, updatedAt: now } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof mentorProfileSchema, { ok: true }>;

const timeOffSchema = z
  .object({ start: z.iso.datetime({ offset: true }), end: z.iso.datetime({ offset: true }), note: z.string().trim().max(200).nullable() })
  .refine((value) => new Date(value.start) < new Date(value.end), { message: "The end must be after the start", path: ["end"] });

/** Date-specific exceptions (holidays, travel). Existing bookings are not cancelled by this. */
export const addTimeOffDefinition = {
  name: "bookings.add-time-off",
  access: { kind: "permission", permission: "mentor:self" },
  input: timeOffSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    await ensureMentorProfile(user.id, now);
    const profile = await MentorProfileModel.findById(user.id, { timeOff: 1 }).lean();
    if ((profile?.timeOff.length ?? 0) >= 100) throw new AppError("QUOTA_EXCEEDED", "Remove old time off first.");
    await MentorProfileModel.updateOne({ _id: user.id }, { $push: { timeOff: { start: new Date(input.start), end: new Date(input.end), note: input.note } }, $set: { updatedAt: now } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof timeOffSchema, { ok: true }>;

const removeTimeOffSchema = z.object({ start: z.iso.datetime({ offset: true }) });

export const removeTimeOffDefinition = {
  name: "bookings.remove-time-off",
  access: { kind: "permission", permission: "mentor:self" },
  input: removeTimeOffSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    await MentorProfileModel.updateOne({ _id: user.id }, { $pull: { timeOff: { start: new Date(input.start) } }, $set: { updatedAt: ctx.deps.clock.now() } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof removeTimeOffSchema, { ok: true }>;

const listedSchema = z.object({ mentorId: z.string().trim().min(1).max(64), listed: z.boolean() });

/** An Admin decides which mentors students can book. */
export const setMentorListedDefinition = {
  name: "bookings.set-mentor-listed",
  access: { kind: "permission", permission: "booking:manage" },
  input: listedSchema,
  handler: async (input, ctx) => {
    const mentor = await UserModel.findOne({ _id: input.mentorId, role: "mentor" }, { _id: 1 }).lean();
    if (!mentor) throw new AppError("NOT_FOUND", "Mentor not found.");
    const now = ctx.deps.clock.now();
    await ensureMentorProfile(input.mentorId, now);
    await MentorProfileModel.updateOne({ _id: input.mentorId }, { $set: { listed: input.listed, updatedAt: now } });
    await recordAudit({ actor: actorOf(ctx.user), action: "booking.mentor_listed", targetType: "user", targetId: input.mentorId, meta: ctx.meta, after: { listed: input.listed } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof listedSchema, { ok: true }>;

const minutes = (max: number) => z.coerce.number().int().min(0).max(max).refine((value) => value % SLOT_STEP_MINUTES === 0, `Use a multiple of ${SLOT_STEP_MINUTES} minutes`);

const sessionTypeSchema = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500),
  durationMinutes: minutes(240).refine((value) => value >= 15, "At least 15 minutes"),
  bufferBeforeMinutes: minutes(120),
  bufferAfterMinutes: minutes(120),
  minNoticeHours: z.coerce.number().int().min(0).max(24 * 14),
  maxAdvanceDays: z.coerce.number().int().min(1).max(365),
  productId: z.uuid().nullable(),
});

/** SRD 4.4 step 1: an Admin defines what can be booked. Paid types point at a "session" product. */
export const createSessionTypeDefinition = {
  name: "bookings.create-session-type",
  access: { kind: "permission", permission: "booking:manage" },
  input: sessionTypeSchema,
  handler: async (input, ctx) => {
    if (input.productId) {
      const product = await ProductModel.findById(input.productId, { type: 1, grants: 1 }).lean();
      if (!product || product.type !== "session" || !product.grants.some((grant) => grant.featureKey === "mentor_session")) {
        throw new AppError("VALIDATION_FAILED", "Choose a session product that gives a mentor session credit.", [{ field: "productId", code: "invalid_product", message: "Not a session product." }]);
      }
    }
    const now = ctx.deps.clock.now();
    const [created] = await SessionTypeModel.create([{ ...input, active: true, createdAt: now, updatedAt: now }]);
    await recordAudit({ actor: actorOf(ctx.user), action: "booking.session_type_created", targetType: "sessionType", targetId: created?._id ?? null, meta: ctx.meta, after: input });
    return { id: created?._id ?? "" };
  },
} satisfies GuardDefinition<typeof sessionTypeSchema, { id: string }>;

const sessionTypeActiveSchema = z.object({ sessionTypeId: z.uuid(), active: z.boolean() });

export const setSessionTypeActiveDefinition = {
  name: "bookings.set-session-type-active",
  access: { kind: "permission", permission: "booking:manage" },
  input: sessionTypeActiveSchema,
  handler: async (input, ctx) => {
    const result = await SessionTypeModel.updateOne({ _id: input.sessionTypeId }, { $set: { active: input.active, updatedAt: ctx.deps.clock.now() } });
    if (result.matchedCount === 0) throw new AppError("NOT_FOUND", "Session type not found.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof sessionTypeActiveSchema, { ok: true }>;

export type MentorCard = { id: string; name: string; headline: string; bio: string; destinations: string[]; timeZone: string };

/** Mentors students can book: listed by an Admin and with some availability. */
export async function listBookableMentors(): Promise<MentorCard[]> {
  const profiles = await MentorProfileModel.find({ listed: true, "weeklyRules.0": op({ $exists: true }) }).lean();
  const users = await UserModel.find({ _id: op({ $in: profiles.map((profile) => profile._id) }), status: "active" }, { name: 1 }).lean();
  const names = new Map(users.map((user) => [user._id, user.name]));
  return profiles
    .filter((profile) => names.has(profile._id))
    .map((profile) => ({ id: profile._id, name: names.get(profile._id) ?? "", headline: profile.headline, bio: profile.bio, destinations: profile.destinations, timeZone: profile.timeZone }));
}

export async function getMentorProfile(mentorId: string): Promise<MentorProfileRecord | null> {
  return MentorProfileModel.findById(mentorId).lean();
}

export async function listSessionTypes(options: { includeInactive?: boolean } = {}): Promise<SessionTypeRecord[]> {
  return SessionTypeModel.find(options.includeInactive ? {} : { active: true }).sort({ durationMinutes: 1, name: 1 }).lean();
}

/** Admin view: every mentor account and whether they're listed. */
export async function listMentorsForAdmin(): Promise<{ id: string; name: string; email: string; listed: boolean; rules: number }[]> {
  const mentors = await UserModel.find({ role: "mentor" }, { name: 1, email: 1 }).sort({ name: 1 }).lean();
  const profiles = await MentorProfileModel.find({ _id: op({ $in: mentors.map((mentor) => mentor._id) }) }, { listed: 1, weeklyRules: 1 }).lean();
  const byId = new Map(profiles.map((profile) => [profile._id, profile]));
  return mentors.map((mentor) => ({ id: mentor._id, name: mentor.name, email: mentor.email, listed: byId.get(mentor._id)?.listed ?? false, rules: byId.get(mentor._id)?.weeklyRules.length ?? 0 }));
}
