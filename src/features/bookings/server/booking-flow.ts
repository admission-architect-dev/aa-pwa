import "server-only";

import mongoose, { type ClientSession } from "mongoose";
import { z } from "zod";

import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { assertCanPayFor, cancelUnpaidOrder, createOrder } from "@/features/payments/server/checkout";
import { consumeEntitlement, hasEntitlement, returnEntitlementUnit } from "@/features/payments/server/entitlements";
import { EntitlementModel, OrderModel } from "@/features/payments/server/payment.model";
import { performRefund } from "@/features/payments/server/refunds";
import { getSettings } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { assertGuardianConsent } from "@/lib/auth/guardian-consent";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";
import { formatInZone } from "@/lib/time/zoned";

import { ACTIVE_BOOKING_STATUSES, type BookingStatus } from "../constants/booking.constants";
import { cellsFor, generateSlots, type Slot } from "../slots";
import { BookingLockModel, BookingModel, type BookingRecord, MentorProfileModel, SessionTypeModel, type SessionTypeRecord } from "./booking.model";
import { newDailyRoomName, provisionRoom, removeRoom } from "./booking-video";

type BookingDeps = Pick<ServerDeps, "env" | "clock" | "email">;

const ACTIVE: BookingStatus[] = [...ACTIVE_BOOKING_STATUSES];
const HOLDING: BookingStatus[] = ["held", "pending_payment"];

function slotTaken(): AppError {
  return new AppError("BOOKING_SLOT_TAKEN", "Someone has just taken this time. Please choose another.");
}

/** BOOK-02: claims every 15-minute cell of the block. A clash fails at the database. */
async function lockBlock(booking: Pick<BookingRecord, "_id" | "mentorId" | "blockStart" | "blockEnd">, session: ClientSession): Promise<void> {
  const locks = cellsFor(booking.blockStart, booking.blockEnd).map((cell) => ({ _id: `${booking.mentorId}:${cell.toISOString()}`, bookingId: booking._id, mentorId: booking.mentorId }));
  try {
    await BookingLockModel.insertMany(locks, { session, ordered: true });
  } catch (error) {
    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) throw slotTaken();
    throw error;
  }
}

async function releaseLocks(bookingId: string, session: ClientSession): Promise<void> {
  await BookingLockModel.deleteMany({ bookingId }, { session });
}

/** Holds whose 10 minutes ran out free their time (BOOK-02 "TTL plus job"); also run before every new booking. */
export async function releaseExpiredHolds(now: Date, session: ClientSession, mentorId?: string): Promise<string[]> {
  const expired = await BookingModel.find({ status: op({ $in: HOLDING }), holdExpiresAt: op({ $lte: now }), ...(mentorId ? { mentorId } : {}) }, { _id: 1 })
    .session(session)
    .lean();
  for (const { _id } of expired) {
    const updated = await BookingModel.updateOne(
      { _id, status: op({ $in: HOLDING }) },
      { $set: { status: "cancelled", cancelledBy: "system", cancelledAt: now, updatedAt: now } },
      { session },
    );
    if (updated.modifiedCount === 1) await releaseLocks(_id, session);
  }
  return expired.map((booking) => booking._id);
}

/**
 * Moves a booking to confirmed and names its private Daily room (BOOK-03/05). The room itself is
 * made after the transaction (provisionRoom), or on first join if Daily is down: confirming never
 * waits for, or fails because of, the video provider.
 */
export async function confirmBooking(bookingId: string, from: BookingStatus[], now: Date, session: ClientSession, entitlementId: string | null): Promise<boolean> {
  const updated = await BookingModel.updateOne(
    { _id: bookingId, status: op({ $in: from }) },
    { $set: { status: "confirmed", dailyRoomName: newDailyRoomName(bookingId), holdExpiresAt: null, ...(entitlementId ? { entitlementId } : {}), updatedAt: now } },
    { session },
  );
  return updated.modifiedCount === 1;
}

/** BOOK-01: free slots for one mentor and session type in a time range (UTC). */
export async function getAvailableSlots(mentorId: string, sessionType: SessionTypeRecord, from: Date, to: Date, now: Date, ignoreBookingId?: string): Promise<Slot[]> {
  const profile = await MentorProfileModel.findById(mentorId).lean();
  if (!profile) return [];
  const busy = await BookingModel.find(
    {
      mentorId,
      status: op({ $in: ACTIVE }),
      blockEnd: op({ $gt: from }),
      blockStart: op({ $lt: new Date(to.getTime() + 4 * HOUR_MS) }),
      ...(ignoreBookingId ? { _id: op({ $ne: ignoreBookingId }) } : {}),
    },
    { blockStart: 1, blockEnd: 1, status: 1, holdExpiresAt: 1 },
  ).lean();
  return generateSlots({
    rules: profile.weeklyRules,
    timeZone: profile.timeZone,
    timeOff: profile.timeOff.map((off) => ({ start: off.start, end: off.end })),
    busy: busy
      .filter((booking) => !(HOLDING.includes(booking.status) && booking.holdExpiresAt && booking.holdExpiresAt <= now))
      .map((booking) => ({ start: booking.blockStart, end: booking.blockEnd })),
    type: sessionType,
    from,
    to,
    now,
  });
}

async function requireSlot(mentorId: string, sessionType: SessionTypeRecord, startAt: Date, now: Date, ignoreBookingId?: string): Promise<Slot> {
  const slots = await getAvailableSlots(mentorId, sessionType, new Date(startAt.getTime() - MINUTE_MS), new Date(startAt.getTime() + MINUTE_MS), now, ignoreBookingId);
  const slot = slots.find((candidate) => candidate.start.getTime() === startAt.getTime());
  if (!slot) throw slotTaken();
  return slot;
}

async function timeZoneOf(userId: string): Promise<string> {
  const profile = await mongoose.connection.collection<{ _id: string; timeZone?: string | null }>("profiles").findOne({ _id: userId }, { projection: { timeZone: 1 } });
  return profile?.timeZone ?? "Asia/Karachi";
}

/** Notifications for a booking event, to the student and/or mentor, in their own time zones. */
async function tell(
  booking: Pick<BookingRecord, "_id" | "studentId" | "mentorId" | "startAt">,
  events: { student?: "booking.confirmed" | "booking.cancelled" | "booking.rescheduled"; mentor?: "booking.requested" | "booking.cancelled" | "booking.rescheduled" },
  deps: BookingDeps,
): Promise<void> {
  const users = await UserModel.find({ _id: op({ $in: [booking.studentId, booking.mentorId] }) }, { name: 1 }).lean();
  const name = (id: string) => users.find((user) => user._id === id)?.name ?? "your mentor";
  const queued: string[] = [];
  if (events.student) {
    const startsAt = formatInZone(booking.startAt, await timeZoneOf(booking.studentId));
    const data = events.student === "booking.confirmed" ? { mentorName: name(booking.mentorId), startsAt, bookingId: booking._id } : { otherName: name(booking.mentorId), startsAt, bookingId: booking._id };
    queued.push(...(await notify(booking.studentId, events.student, data as never, deps)).deliveryIds);
  }
  if (events.mentor) {
    const startsAt = formatInZone(booking.startAt, (await MentorProfileModel.findById(booking.mentorId, { timeZone: 1 }).lean())?.timeZone ?? "Asia/Karachi");
    const data = events.mentor === "booking.requested" ? { studentName: name(booking.studentId), startsAt, bookingId: booking._id } : { otherName: name(booking.studentId), startsAt, bookingId: booking._id };
    queued.push(...(await notify(booking.mentorId, events.mentor, data as never, deps)).deliveryIds);
  }
  await sendQueuedEmails(queued, deps);
}

// ─── Booking (SRD 4.4 steps 2–4) ───────────────────────────────────────────

const bookSchema = z.object({
  mentorId: z.string().trim().min(1).max(64),
  sessionTypeId: z.uuid(),
  startAt: z.iso.datetime({ offset: true }),
  idempotencyKey: z.uuid(),
  /** A parent booking for a linked child (PAY-09). */
  studentId: z.string().trim().min(1).max(64).optional(),
  /** BOOK-08: use a package credit if there is one. */
  useCredit: z.boolean(),
});

export type BookResult = { bookingId: string; status: BookingStatus; redirectUrl: string | null };

/**
 * Holds the slot (BOOK-02) and then: free types wait for the mentor (BOOK-03 "admin
 * for free sessions"), a package credit confirms at once (BOOK-08), otherwise a
 * pending order is created and only its verified webhook confirms (BOOK-03).
 */
export const bookSessionDefinition = {
  name: "bookings.book",
  access: { kind: "authenticated" },
  input: bookSchema,
  rateLimit: { limit: 30, windowMs: HOUR_MS },
  handler: async (input, ctx): Promise<BookResult> => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (!["student", "parent"].includes(user.role)) throw new AppError("FORBIDDEN", "Only students and parents can book sessions.");
    await assertGuardianConsent(user, ctx.deps);
    const studentId = input.studentId ?? user.id;
    await assertCanPayFor(user.id, studentId);
    if (input.mentorId === studentId) throw new AppError("VALIDATION_FAILED", "You can't book yourself.");

    const existing = await BookingModel.findOne({ bookedBy: user.id, idempotencyKey: input.idempotencyKey }).lean();
    if (existing) return { bookingId: existing._id, status: existing.status, redirectUrl: existing.status === "pending_payment" && existing.orderId ? `/payments/${existing.orderId}` : null };

    const sessionType = await SessionTypeModel.findOne({ _id: input.sessionTypeId, active: true }).lean();
    if (!sessionType) throw new AppError("NOT_FOUND", "This session type isn't available.");
    const mentorListed = await MentorProfileModel.exists({ _id: input.mentorId, listed: true });
    if (!mentorListed) throw new AppError("NOT_FOUND", "This mentor isn't taking bookings.");

    const now = ctx.deps.clock.now();
    const startAt = new Date(input.startAt);
    const slot = await requireSlot(input.mentorId, sessionType, startAt, now);
    const settings = await getSettings();
    const holdMinutes = settings["booking.holdMinutes"];
    const useCredit = input.useCredit && sessionType.productId !== null && (await hasEntitlement(studentId, "mentor_session", now));

    const result = await withTransaction(async (session): Promise<{ booking: BookingRecord; redirectUrl: string | null }> => {
      await releaseExpiredHolds(now, session, input.mentorId);
      const [created] = await BookingModel.create(
        [
          {
            mentorId: input.mentorId,
            studentId,
            bookedBy: user.id,
            sessionTypeId: sessionType._id,
            sessionName: sessionType.name,
            startAt: slot.start,
            endAt: slot.end,
            blockStart: slot.blockStart,
            blockEnd: slot.blockEnd,
            status: "held",
            paidWith: sessionType.productId === null ? "free" : useCredit ? "credit" : "order",
            orderId: null,
            entitlementId: null,
            holdExpiresAt: new Date(now.getTime() + holdMinutes * MINUTE_MS),
            meetingUrl: null,
            dailyRoomName: null,
            reschedules: 0,
            idempotencyKey: input.idempotencyKey,
            cancelledBy: null,
            cancelledAt: null,
            reminder24SentAt: null,
            reminder1SentAt: null,
            rating: null,
            ratingComment: null,
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session },
      );
      if (!created) throw new Error("Booking not created");
      const booking = created.toObject();
      await lockBlock(booking, session);

      if (sessionType.productId === null) {
        await BookingModel.updateOne({ _id: booking._id }, { $set: { status: "pending_approval", holdExpiresAt: null } }, { session });
        return { booking: { ...booking, status: "pending_approval" }, redirectUrl: null };
      }
      if (useCredit) {
        const { entitlementId } = await consumeEntitlement(studentId, "mentor_session", now, session);
        await confirmBooking(booking._id, ["held"], now, session, entitlementId);
        return { booking: { ...booking, status: "confirmed" }, redirectUrl: null };
      }
      const order = await createOrder(
        {
          payerId: user.id,
          beneficiaryId: studentId,
          productId: sessionType.productId,
          currency: null,
          couponCode: null,
          idempotencyKey: input.idempotencyKey,
          context: { kind: "booking", bookingId: booking._id },
          expiresInMinutes: holdMinutes,
        },
        ctx.deps,
        session,
      );
      const status: BookingStatus = order.status === "paid" ? "confirmed" : "pending_payment";
      if (status === "pending_payment") await BookingModel.updateOne({ _id: booking._id, status: "held" }, { $set: { status, orderId: order.orderId } }, { session });
      else await BookingModel.updateOne({ _id: booking._id }, { $set: { orderId: order.orderId } }, { session });
      return { booking: { ...booking, status, orderId: order.orderId }, redirectUrl: order.redirectUrl };
    });

    await recordAudit({ actor: actorOf(user), action: "booking.created", targetType: "booking", targetId: result.booking._id, meta: ctx.meta, after: { status: result.booking.status, startAt: result.booking.startAt } });
    const deps = ctx.deps;
    const booking = result.booking;
    ctx.defer(async () => {
      if (booking.status === "confirmed") {
        await provisionRoom(booking._id, deps);
        await tell(booking, { student: "booking.confirmed", mentor: "booking.requested" }, deps);
      }
      if (booking.status === "pending_approval") await tell(booking, { mentor: "booking.requested" }, deps);
    });
    return { bookingId: booking._id, status: booking.status, redirectUrl: result.redirectUrl };
  },
} satisfies GuardDefinition<typeof bookSchema, BookResult>;

// ─── Access to one booking (BOOK-05) ───────────────────────────────────────

/** RBAC-02: the student, whoever booked it, the mentor, or booking staff. Others get 404. */
export async function findBookingFor(user: SessionUser, bookingId: string): Promise<BookingRecord | null> {
  const booking = await BookingModel.findById(bookingId).lean();
  if (!booking) return null;
  const allowed = booking.studentId === user.id || booking.bookedBy === user.id || booking.mentorId === user.id || user.permissions.has("booking:manage");
  return allowed ? booking : null;
}

const bookingIdSchema = z.object({ bookingId: z.uuid() });

// ─── Student cancellation and rescheduling (BOOK-04) ───────────────────────

/**
 * Up to the free window before the start: the money or credit comes back.
 * Inside it: no refund, the slot is released. Unpaid holds just end.
 */
export const cancelBookingDefinition = {
  name: "bookings.cancel",
  access: { kind: "authenticated" },
  input: bookingIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const booking = await BookingModel.findOne({ _id: input.bookingId, $or: [{ studentId: user.id }, { bookedBy: user.id }] }).lean();
    if (!booking) throw new AppError("NOT_FOUND", "Booking not found.");
    if (!ACTIVE.includes(booking.status)) throw new AppError("INVALID_STATE", "This booking can't be cancelled.");
    const now = ctx.deps.clock.now();
    const freeHours = (await getSettings())["booking.freeCancelHours"];
    const inPolicy = booking.startAt.getTime() - now.getTime() >= freeHours * HOUR_MS;
    let outcome: "cancelled" | "refunded" | "credit_returned" | "no_refund" = "cancelled";

    if (booking.status === "confirmed" && booking.paidWith === "order" && inPolicy && booking.orderId) {
      // The refund's booking handler cancels this booking and frees its time in the same transaction.
      const order = await OrderModel.findById(booking.orderId, { totalMinor: 1, refundedMinor: 1 }).lean();
      if (order && order.totalMinor - order.refundedMinor > 0) {
        await performRefund(
          { orderId: booking.orderId, amountMinor: order.totalMinor - order.refundedMinor, reason: "Session cancelled in time by the student", revokeAccess: true, actor: actorOf(user), refundedBy: "system", meta: ctx.meta },
          ctx.deps,
        );
        await BookingModel.updateOne({ _id: booking._id }, { $set: { status: "refunded", cancelledBy: "student", cancelledAt: now, updatedAt: now } });
        outcome = "refunded";
      }
    }
    if (outcome === "cancelled") {
      await withTransaction(async (session) => {
        const updated = await BookingModel.updateOne(
          { _id: booking._id, status: booking.status },
          { $set: { status: "cancelled", cancelledBy: "student", cancelledAt: now, updatedAt: now } },
          { session },
        );
        if (updated.modifiedCount === 0) throw new AppError("INVALID_STATE", "This booking changed. Refresh and try again.");
        await releaseLocks(booking._id, session);
        if (HOLDING.includes(booking.status) && booking.orderId) {
          const order = await OrderModel.findById(booking.orderId).session(session).lean();
          if (order) await cancelUnpaidOrder(order, "cancelled", now, session);
        }
        if (booking.status === "confirmed" && booking.paidWith === "credit" && booking.entitlementId) {
          if (inPolicy) {
            await returnEntitlementUnit(booking.entitlementId, session);
            outcome = "credit_returned";
          } else outcome = "no_refund";
        } else if (booking.status === "confirmed" && booking.paidWith === "order") outcome = "no_refund";
      });
    }
    await recordAudit({ actor: actorOf(user), action: "booking.cancelled", targetType: "booking", targetId: booking._id, meta: ctx.meta, before: { status: booking.status }, after: { outcome } });
    const deps = ctx.deps;
    if (booking.status === "confirmed") {
      ctx.defer(async () => {
        await removeRoom(booking, deps);
        await tell(booking, { mentor: "booking.cancelled" }, deps);
      });
    }
    return { outcome };
  },
} satisfies GuardDefinition<typeof bookingIdSchema, { outcome: "cancelled" | "refunded" | "credit_returned" | "no_refund" }>;

const rescheduleSchema = z.object({ bookingId: z.uuid(), startAt: z.iso.datetime({ offset: true }) });

/** BOOK-04: free reschedule up to the window, at most the configured number of times (third: 422). */
export const rescheduleBookingDefinition = {
  name: "bookings.reschedule",
  access: { kind: "authenticated" },
  input: rescheduleSchema,
  rateLimit: { limit: 20, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const booking = await BookingModel.findOne({ _id: input.bookingId, $or: [{ studentId: user.id }, { bookedBy: user.id }] }).lean();
    if (!booking) throw new AppError("NOT_FOUND", "Booking not found.");
    if (booking.status !== "confirmed") throw new AppError("INVALID_STATE", "Only confirmed sessions can be moved.");
    const settings = await getSettings();
    const now = ctx.deps.clock.now();
    if (booking.reschedules >= settings["booking.maxReschedules"]) {
      throw new AppError("BUSINESS_RULE_VIOLATION", `A session can be moved at most ${settings["booking.maxReschedules"]} times. Cancel it instead.`);
    }
    if (booking.startAt.getTime() - now.getTime() < settings["booking.freeCancelHours"] * HOUR_MS) {
      throw new AppError("BUSINESS_RULE_VIOLATION", `Sessions can only be moved more than ${settings["booking.freeCancelHours"]} hours before they start.`);
    }
    const sessionType = await SessionTypeModel.findById(booking.sessionTypeId).lean();
    if (!sessionType) throw new AppError("NOT_FOUND", "Session type not found.");
    const startAt = new Date(input.startAt);
    const slot = await requireSlot(booking.mentorId, sessionType, startAt, now, booking._id);
    await withTransaction(async (session) => {
      await releaseExpiredHolds(now, session, booking.mentorId);
      await releaseLocks(booking._id, session);
      const moved = await BookingModel.updateOne(
        { _id: booking._id, status: "confirmed", reschedules: booking.reschedules },
        {
          $set: { startAt: slot.start, endAt: slot.end, blockStart: slot.blockStart, blockEnd: slot.blockEnd, reminder24SentAt: null, reminder1SentAt: null, updatedAt: now },
          $inc: { reschedules: 1 },
        },
        { session },
      );
      if (moved.modifiedCount === 0) throw new AppError("INVALID_STATE", "This booking changed. Refresh and try again.");
      await lockBlock({ _id: booking._id, mentorId: booking.mentorId, blockStart: slot.blockStart, blockEnd: slot.blockEnd }, session);
    });
    await recordAudit({ actor: actorOf(user), action: "booking.rescheduled", targetType: "booking", targetId: booking._id, meta: ctx.meta, before: { startAt: booking.startAt }, after: { startAt: slot.start } });
    const deps = ctx.deps;
    ctx.defer(async () => {
      // The room's expiry follows the new time.
      await provisionRoom(booking._id, deps);
      await tell({ ...booking, startAt: slot.start }, { mentor: "booking.rescheduled", student: "booking.rescheduled" }, deps);
    });
    return { startAt: slot.start.toISOString() };
  },
} satisfies GuardDefinition<typeof rescheduleSchema, { startAt: string }>;

// ─── Mentor and staff actions ──────────────────────────────────────────────

async function bookingForMentor(user: SessionUser, bookingId: string): Promise<BookingRecord> {
  const booking = await BookingModel.findById(bookingId).lean();
  if (!booking || (booking.mentorId !== user.id && !user.permissions.has("booking:manage"))) throw new AppError("NOT_FOUND", "Booking not found.");
  return booking;
}

/**
 * BOOK-03: free sessions are confirmed by the mentor or an Admin. Students
 * can't call this (403); paid sessions are only confirmed by the payment webhook.
 */
export const confirmFreeBookingDefinition = {
  name: "bookings.confirm-free",
  access: { kind: "permission", permission: "booking:confirm" },
  input: bookingIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const booking = await bookingForMentor(user, input.bookingId);
    if (booking.paidWith !== "free") throw new AppError("FORBIDDEN", "Paid sessions are confirmed by their payment.");
    const now = ctx.deps.clock.now();
    const done = await withTransaction((session) => confirmBooking(booking._id, ["pending_approval"], now, session, null));
    if (!done) throw new AppError("INVALID_STATE", "This booking isn't waiting for confirmation.");
    await recordAudit({ actor: actorOf(user), action: "booking.confirmed", targetType: "booking", targetId: booking._id, meta: ctx.meta });
    const deps = ctx.deps;
    ctx.defer(async () => {
      await provisionRoom(booking._id, deps);
      await tell(booking, { student: "booking.confirmed" }, deps);
    });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof bookingIdSchema, { ok: true }>;

/**
 * BOOK-04: a mentor cancelling always makes the student whole. The session
 * credit comes back (free reschedule); for a paid session the student can
 * instead ask for their money back (refundMentorCancelled).
 */
export const mentorCancelBookingDefinition = {
  name: "bookings.mentor-cancel",
  access: { kind: "permission", permission: "booking:confirm" },
  input: bookingIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const booking = await bookingForMentor(user, input.bookingId);
    if (!["confirmed", "pending_approval"].includes(booking.status)) throw new AppError("INVALID_STATE", "This booking can't be cancelled.");
    const now = ctx.deps.clock.now();
    const by = booking.mentorId === user.id ? "mentor" : "admin";
    await withTransaction(async (session) => {
      const updated = await BookingModel.updateOne({ _id: booking._id, status: booking.status }, { $set: { status: "cancelled", cancelledBy: by, cancelledAt: now, updatedAt: now } }, { session });
      if (updated.modifiedCount === 0) throw new AppError("INVALID_STATE", "This booking changed. Refresh and try again.");
      await releaseLocks(booking._id, session);
      if (booking.entitlementId) await returnEntitlementUnit(booking.entitlementId, session);
    });
    await recordAudit({ actor: actorOf(user), action: "booking.cancelled_by_mentor", targetType: "booking", targetId: booking._id, meta: ctx.meta, before: { status: booking.status } });
    const deps = ctx.deps;
    ctx.defer(async () => {
      await removeRoom(booking, deps);
      await tell(booking, { student: "booking.cancelled" }, deps);
    });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof bookingIdSchema, { ok: true }>;

/** After a mentor cancels a paid session, the student may take a full refund instead of the credit. */
export const refundMentorCancelledDefinition = {
  name: "bookings.refund-mentor-cancelled",
  access: { kind: "authenticated" },
  input: bookingIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const booking = await BookingModel.findOne({ _id: input.bookingId, $or: [{ studentId: user.id }, { bookedBy: user.id }] }).lean();
    if (!booking) throw new AppError("NOT_FOUND", "Booking not found.");
    if (booking.status !== "cancelled" || !["mentor", "admin"].includes(booking.cancelledBy ?? "") || booking.paidWith !== "order" || !booking.orderId) {
      throw new AppError("INVALID_STATE", "This booking can't be refunded this way.");
    }
    // Only while the returned credit is unused, so the student can't have both.
    const credit = booking.entitlementId ? await EntitlementModel.findById(booking.entitlementId).lean() : null;
    if (!credit || credit.revokedAt || (credit.quantity !== null && credit.used >= credit.quantity)) throw new AppError("INVALID_STATE", "The session credit has already been used.");
    const order = await OrderModel.findById(booking.orderId, { totalMinor: 1, refundedMinor: 1 }).lean();
    if (!order || order.totalMinor - order.refundedMinor <= 0) throw new AppError("INVALID_STATE", "This order has already been refunded.");
    await performRefund(
      { orderId: booking.orderId, amountMinor: order.totalMinor - order.refundedMinor, reason: "Mentor cancelled the session", revokeAccess: true, actor: actorOf(user), refundedBy: "system", meta: ctx.meta },
      ctx.deps,
    );
    await BookingModel.updateOne({ _id: booking._id }, { $set: { status: "refunded", updatedAt: ctx.deps.clock.now() } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof bookingIdSchema, { ok: true }>;

const outcomeSchema = z.object({ bookingId: z.uuid(), outcome: z.enum(["completed", "no_show"]) });

/** SRD 4.4 step 6: the mentor marks the session done or missed (no-show only after the grace minutes). */
export const markOutcomeDefinition = {
  name: "bookings.mark-outcome",
  access: { kind: "permission", permission: "booking:confirm" },
  input: outcomeSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const booking = await bookingForMentor(user, input.bookingId);
    if (booking.status !== "confirmed") throw new AppError("INVALID_STATE", "Only confirmed sessions can be marked.");
    const now = ctx.deps.clock.now();
    if (now < booking.startAt) throw new AppError("INVALID_STATE", "The session hasn't started yet.");
    const graceMinutes = (await getSettings())["booking.noShowMinutes"];
    if (input.outcome === "no_show" && now.getTime() < booking.startAt.getTime() + graceMinutes * MINUTE_MS) {
      throw new AppError("INVALID_STATE", `Wait ${graceMinutes} minutes after the start before marking a no-show.`);
    }
    await BookingModel.updateOne({ _id: booking._id, status: "confirmed" }, { $set: { status: input.outcome, updatedAt: now } });
    await recordAudit({ actor: actorOf(user), action: `booking.${input.outcome}`, targetType: "booking", targetId: booking._id, meta: ctx.meta });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof outcomeSchema, { ok: true }>;

const rateSchema = z.object({ bookingId: z.uuid(), rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(1000) });

/** SRD 4.4 step 6: the student rates a completed session, once. */
export const rateBookingDefinition = {
  name: "bookings.rate",
  access: { kind: "authenticated" },
  input: rateSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const updated = await BookingModel.updateOne(
      { _id: input.bookingId, studentId: user.id, status: "completed", rating: null },
      { $set: { rating: input.rating, ratingComment: input.comment || null, updatedAt: ctx.deps.clock.now() } },
    );
    if (updated.modifiedCount === 0) throw new AppError("NOT_FOUND", "There's no completed session to rate here.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof rateSchema, { ok: true }>;
