import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { runBookingsJob } from "@/features/bookings/server/booking-jobs";
import {
  bookSessionDefinition,
  cancelBookingDefinition,
  confirmFreeBookingDefinition,
  getAvailableSlots,
  markOutcomeDefinition,
  mentorCancelBookingDefinition,
  refundMentorCancelledDefinition,
  rescheduleBookingDefinition,
} from "@/features/bookings/server/booking-flow";
import { saveNoteDefinition } from "@/features/bookings/server/booking-notes";
import { bookingIcsDefinition, getBookingDetail } from "@/features/bookings/server/booking-queries";
import { BookingLockModel, BookingModel, MentorProfileModel, type SessionTypeRecord } from "@/features/bookings/server/booking.model";
import { createSessionTypeDefinition, setMentorListedDefinition, updateMentorProfileDefinition } from "@/features/bookings/server/mentors";
import { NotificationModel } from "@/features/notifications/server/notification.model";
import { createProductDefinition, setPriceDefinition } from "@/features/payments/server/catalog";
import { startCheckoutDefinition } from "@/features/payments/server/checkout";
import { hasEntitlement } from "@/features/payments/server/entitlements";
import { sandboxWebhook } from "@/features/payments/server/gateways";
import { OrderModel } from "@/features/payments/server/payment.model";
import { handleWebhook } from "@/features/payments/server/webhook";
import { clearSettingsCache } from "@/features/settings/server/settings";
import type { SessionUser } from "@/lib/auth/session";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T00:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
let superAdmin: SessionUser;
let admin: SessionUser;
let mentor: SessionUser;
let paidType: string;
let freeType: string;
let sessionProduct: string;

async function pay(orderId: string, id?: string) {
  const order = await OrderModel.findById(orderId).lean();
  const { rawBody, headers } = sandboxWebhook({ type: "payment.succeeded", orderId, amountMinor: order!.totalMinor, currency: order!.currency, id }, deps.env);
  return handleWebhook("sandbox", rawBody, headers, deps);
}

/** A slot at hh:00 Karachi time on 2026-12-0d (UTC = local - 5 h). */
const at = (day: number, hour: number) => new Date(Date.UTC(2026, 11, day, hour - 5)).toISOString();

async function book(student: SessionUser, startAt: string, extra: Record<string, unknown> = {}) {
  return runAs(bookSessionDefinition, { mentorId: mentor.id, sessionTypeId: paidType, startAt, idempotencyKey: crypto.randomUUID(), useCredit: false, ...extra }, student, deps);
}

describe("BOOK mentorship bookings", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    time.set("2026-12-01T00:00:00Z");
    for (const name of await mongoose.connection.db!.listCollections().toArray()) {
      if (!name.name.startsWith("system.")) await mongoose.connection.collection(name.name).deleteMany({});
    }
    superAdmin = await makeUser("super_admin");
    admin = await makeUser("admin");
    mentor = await makeUser("mentor", { name: "Sara Mentor" });
    expectOk(
      await runAs(
        updateMentorProfileDefinition,
        { headline: "UK admissions", bio: "", destinations: ["GB"], timeZone: "Asia/Karachi", weeklyRules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "09:00", end: "17:00" })) },
        mentor,
        deps,
      ),
    );
    expectOk(await runAs(setMentorListedDefinition, { mentorId: mentor.id, listed: true }, admin, deps));
    sessionProduct = expectOk(
      await runAs(createProductDefinition, { sku: "power-hour", name: "Strategy Power Hour", description: "", type: "session", grants: [{ featureKey: "mentor_session", quantity: 1, validityDays: 180 }], periodDays: null }, superAdmin, deps),
    ).id;
    expectOk(await runAs(setPriceDefinition, { productId: sessionProduct, currency: "PKR", amount: "8000" }, superAdmin, deps));
    paidType = expectOk(
      await runAs(createSessionTypeDefinition, { name: "Power hour", description: "", durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, minNoticeHours: 12, maxAdvanceDays: 60, productId: sessionProduct }, admin, deps),
    ).id;
    freeType = expectOk(
      await runAs(createSessionTypeDefinition, { name: "Discovery call", description: "", durationMinutes: 30, bufferBeforeMinutes: 0, bufferAfterMinutes: 0, minNoticeHours: 12, maxAdvanceDays: 60, productId: null }, admin, deps),
    ).id;
  });

  it("QA #17: the server refuses overlapping weekly hours on one day and keeps the saved hours", async () => {
    const profile = (weeklyRules: { weekday: number; start: string; end: string }[]) => ({ headline: "UK admissions", bio: "", destinations: ["GB"], timeZone: "Asia/Karachi", weeklyRules });
    const refused = await runAs(updateMentorProfileDefinition, profile([{ weekday: 1, start: "09:00", end: "12:00" }, { weekday: 1, start: "11:00", end: "14:00" }]), mentor, deps);
    expect(refused).toMatchObject({ ok: false, status: 400, code: "VALIDATION_FAILED" });
    expect(!refused.ok && refused.message).toContain("These hours overlap. Change one before saving.");
    const saved = await MentorProfileModel.findById(mentor.id, { weeklyRules: 1 }).lean();
    expect(saved?.weeklyRules).toHaveLength(7);
    expect(saved?.weeklyRules.every((rule) => rule.start === "09:00" && rule.end === "17:00")).toBe(true);

    const touching = [{ weekday: 1, start: "09:00", end: "12:00" }, { weekday: 1, start: "12:00", end: "14:00" }, { weekday: 2, start: "10:00", end: "13:00" }];
    expectOk(await runAs(updateMentorProfileDefinition, profile(touching), mentor, deps));
    expect((await MentorProfileModel.findById(mentor.id, { weeklyRules: 1 }).lean())?.weeklyRules).toHaveLength(3);
  });

  it("BOOK-02 acceptance: 20 parallel requests for one slot give exactly one hold; the rest get 409", async () => {
    const students = await Promise.all(Array.from({ length: 20 }, () => makeUser("student")));
    const results = await Promise.all(students.map((student) => book(student, at(3, 10))));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const refused = results.filter((result) => !result.ok);
    expect(refused).toHaveLength(19);
    expect(refused.every((result) => !result.ok && result.status === 409 && result.code === "BOOKING_SLOT_TAKEN")).toBe(true);
    expect(await BookingModel.countDocuments({ status: "pending_payment" })).toBe(1);
  });

  it("an overlapping slot of another length is also refused (time, not just start)", async () => {
    expectOk(await book(await makeUser("student"), at(3, 10)));
    const overlap = await runAs(bookSessionDefinition, { mentorId: mentor.id, sessionTypeId: freeType, startAt: new Date(Date.parse(at(3, 10)) + 30 * 60_000).toISOString(), idempotencyKey: crypto.randomUUID(), useCredit: false }, await makeUser("student"), deps);
    expect(overlap).toMatchObject({ ok: false, status: 409 });
  });

  it("BOOK-03 acceptance: only the verified webhook confirms a paid booking (once); students can't confirm", async () => {
    const student = await makeUser("student");
    const result = expectOk(await book(student, at(3, 10)));
    expect(result.status).toBe("pending_payment");
    expect(await runAs(confirmFreeBookingDefinition, { bookingId: result.bookingId }, student, deps)).toMatchObject({ ok: false, status: 403 });
    const booking = await BookingModel.findById(result.bookingId).lean();
    expect((await pay(booking!.orderId!, "evt_b1")).outcome).toBe("paid");
    expect((await pay(booking!.orderId!, "evt_b1")).outcome).toBe("duplicate");
    const confirmed = await BookingModel.findById(result.bookingId).lean();
    expect(confirmed).toMatchObject({ status: "confirmed", paidWith: "order" });
    // BOOK-05: a private Daily room is named on confirmation (no Jitsi link); see booking-video.test.ts.
    expect(confirmed?.meetingUrl).toBeNull();
    expect(confirmed?.dailyRoomName).toMatch(/^aa-[0-9a-f]{8}-[0-9a-f]{24}$/);
    // The session credit the order granted was used by this booking.
    expect(await hasEntitlement(student.id, "mentor_session", time.clock.now())).toBe(false);
  });

  it("free sessions wait for the mentor; a mentor confirms only their own", async () => {
    const student = await makeUser("student");
    const result = expectOk(await runAs(bookSessionDefinition, { mentorId: mentor.id, sessionTypeId: freeType, startAt: at(4, 9), idempotencyKey: crypto.randomUUID(), useCredit: false }, student, deps));
    expect(result.status).toBe("pending_approval");
    expect(await runAs(confirmFreeBookingDefinition, { bookingId: result.bookingId }, await makeUser("mentor"), deps)).toMatchObject({ ok: false, status: 404 });
    expectOk(await runAs(confirmFreeBookingDefinition, { bookingId: result.bookingId }, mentor, deps));
    expect((await BookingModel.findById(result.bookingId).lean())?.status).toBe("confirmed");
  });

  it("BOOK-04 acceptance: cancel at 25 h refunds; cancel at 23 h doesn't but frees the slot; a third reschedule is 422", async () => {
    const early = await makeUser("student");
    const first = expectOk(await book(early, at(5, 10)));
    await pay((await BookingModel.findById(first.bookingId).lean())!.orderId!);
    time.set(new Date(Date.parse(at(5, 10)) - 25 * HOUR_MS).toISOString());
    expect(expectOk(await runAs(cancelBookingDefinition, { bookingId: first.bookingId }, early, deps)).outcome).toBe("refunded");
    const order = await OrderModel.findById((await BookingModel.findById(first.bookingId).lean())!.orderId).lean();
    expect(order).toMatchObject({ status: "refunded" });
    expect(await BookingLockModel.countDocuments({ bookingId: first.bookingId })).toBe(0);

    time.set("2026-12-01T00:00:00Z");
    const late = await makeUser("student");
    const second = expectOk(await book(late, at(6, 10)));
    await pay((await BookingModel.findById(second.bookingId).lean())!.orderId!);
    time.set(new Date(Date.parse(at(6, 10)) - 23 * HOUR_MS).toISOString());
    expect(expectOk(await runAs(cancelBookingDefinition, { bookingId: second.bookingId }, late, deps)).outcome).toBe("no_refund");
    expect((await OrderModel.findById((await BookingModel.findById(second.bookingId).lean())!.orderId).lean())?.status).toBe("paid");
    // The time is free again for someone else.
    time.set("2026-12-01T00:00:00Z");
    expectOk(await book(await makeUser("student"), at(6, 10)));

    const mover = await makeUser("student");
    const third = expectOk(await book(mover, at(8, 9)));
    await pay((await BookingModel.findById(third.bookingId).lean())!.orderId!);
    expectOk(await runAs(rescheduleBookingDefinition, { bookingId: third.bookingId, startAt: at(9, 9) }, mover, deps));
    expectOk(await runAs(rescheduleBookingDefinition, { bookingId: third.bookingId, startAt: at(10, 9) }, mover, deps));
    expect(await runAs(rescheduleBookingDefinition, { bookingId: third.bookingId, startAt: at(11, 9) }, mover, deps)).toMatchObject({ ok: false, status: 422 });
    // The old times were released when it moved.
    expectOk(await book(await makeUser("student"), at(8, 9)));
  });

  it("a mentor cancelling returns the credit; the student can take a refund instead, but not both", async () => {
    const student = await makeUser("student");
    const result = expectOk(await book(student, at(7, 11)));
    await pay((await BookingModel.findById(result.bookingId).lean())!.orderId!);
    expectOk(await runAs(mentorCancelBookingDefinition, { bookingId: result.bookingId }, mentor, deps));
    expect(await hasEntitlement(student.id, "mentor_session", time.clock.now())).toBe(true);
    expectOk(await runAs(refundMentorCancelledDefinition, { bookingId: result.bookingId }, student, deps));
    expect(await hasEntitlement(student.id, "mentor_session", time.clock.now())).toBe(false);
    expect(await runAs(refundMentorCancelledDefinition, { bookingId: result.bookingId }, student, deps)).toMatchObject({ ok: false });
  });

  it("BOOK-05 acceptance: another student gets 404; the calendar file uses UTC", async () => {
    const student = await makeUser("student");
    const result = expectOk(await book(student, at(3, 14)));
    await pay((await BookingModel.findById(result.bookingId).lean())!.orderId!);
    expect(await getBookingDetail(await makeUser("student"), result.bookingId, time.clock.now())).toBeNull();
    expect(await runAs(bookingIcsDefinition, { id: result.bookingId }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 404 });
    const detail = await getBookingDetail(student, result.bookingId, time.clock.now());
    expect(detail?.video).toMatchObject({ phase: "before" });
    const ics = expectOk(await runAs(bookingIcsDefinition, { id: result.bookingId }, student, deps)).text;
    expect(ics).toContain("DTSTART:20261203T090000Z");
    expect(ics).toContain("DTEND:20261203T100000Z");
  });

  it("BOOK-06 acceptance: reminders at 24 h and 1 h, never twice even when runs overlap", async () => {
    const student = await makeUser("student");
    const result = expectOk(await book(student, at(3, 10)));
    await pay((await BookingModel.findById(result.bookingId).lean())!.orderId!);
    const start = Date.parse(at(3, 10));
    time.set(new Date(start - 23 * HOUR_MS).toISOString());
    const runs = await Promise.all([runBookingsJob(deps), runBookingsJob(deps)]);
    expect(runs.reduce((sum, run) => sum + run.reminders, 0)).toBe(1);
    time.set(new Date(start - 50 * 60_000).toISOString());
    expect((await runBookingsJob(deps)).reminders).toBe(1);
    expect((await runBookingsJob(deps)).reminders).toBe(0);
    expect(await NotificationModel.countDocuments({ type: "booking.reminder", userId: student.id })).toBe(2);
  });

  it("BOOK-07 acceptance: private notes stay hidden from the student; an edit after 7 days is version 2", async () => {
    const student = await makeUser("student");
    const result = expectOk(await book(student, at(3, 10)));
    await pay((await BookingModel.findById(result.bookingId).lean())!.orderId!);
    time.set(new Date(Date.parse(at(3, 10)) + 2 * HOUR_MS).toISOString());
    expectOk(await runAs(markOutcomeDefinition, { bookingId: result.bookingId, outcome: "completed" }, mentor, deps));
    expectOk(await runAs(saveNoteDefinition, { bookingId: result.bookingId, body: "Private thoughts", actionItems: [], private: true }, mentor, deps));
    expect((await getBookingDetail(student, result.bookingId, time.clock.now()))?.note).toBeNull();
    expect(expectOk(await runAs(saveNoteDefinition, { bookingId: result.bookingId, body: "Shared plan", actionItems: ["Draft SOP"], private: false }, mentor, deps)).version).toBe(1);
    expect((await getBookingDetail(student, result.bookingId, time.clock.now()))?.note?.body).toBe("Shared plan");
    time.set(new Date(time.clock.now().getTime() + 8 * DAY_MS).toISOString());
    expect(expectOk(await runAs(saveNoteDefinition, { bookingId: result.bookingId, body: "Updated plan", actionItems: [], private: false }, mentor, deps)).version).toBe(2);
    expect(await runAs(saveNoteDefinition, { bookingId: result.bookingId, body: "x", actionItems: [], private: false }, student, deps)).toMatchObject({ ok: false, status: 403 });
  });

  it("BOOK-08 acceptance: buy a 5-credit package, book 5 with credits, the sixth needs payment", async () => {
    const student = await makeUser("student");
    const pack = expectOk(
      await runAs(createProductDefinition, { sku: "five-pack", name: "5 sessions", description: "", type: "package", grants: [{ featureKey: "mentor_session", quantity: 5, validityDays: 180 }], periodDays: null }, superAdmin, deps),
    ).id;
    expectOk(await runAs(setPriceDefinition, { productId: pack, currency: "PKR", amount: "35000" }, superAdmin, deps));
    const { orderId } = expectOk(await runAs(startCheckoutDefinition, { productId: pack, idempotencyKey: crypto.randomUUID() }, student, deps));
    await pay(orderId);
    for (let day = 2; day <= 6; day += 1) {
      expect(expectOk(await book(student, at(day, 15), { useCredit: true })).status).toBe("confirmed");
    }
    expect(expectOk(await book(student, at(7, 15), { useCredit: true })).status).toBe("pending_payment");
  });

  it("an expired hold frees the slot; a late payment becomes a session credit", async () => {
    const student = await makeUser("student");
    const result = expectOk(await book(student, at(3, 12)));
    const booking = await BookingModel.findById(result.bookingId).lean();
    time.advanceMinutes(11);
    expect((await runBookingsJob(deps)).released).toBe(1);
    expect((await BookingModel.findById(result.bookingId).lean())?.status).toBe("cancelled");
    const sessionType = (await mongoose.connection.collection<SessionTypeRecord>("sessionTypes").findOne({ _id: paidType }))!;
    const slots = await getAvailableSlots(mentor.id, sessionType, new Date(at(3, 12)), new Date(at(3, 13)), time.clock.now());
    expect(slots.some((slot) => slot.start.toISOString() === at(3, 12))).toBe(true);
    expect((await pay(booking!.orderId!)).outcome).toBe("paid");
    expect(await hasEntitlement(student.id, "mentor_session", time.clock.now())).toBe(true);
  });
});
