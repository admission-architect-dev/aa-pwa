import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";

import type { BookingStatus } from "../constants/booking.constants";
import { BookingModel, type BookingRecord } from "./booking.model";
import { findBookingFor } from "./booking-flow";
import { latestNoteFor, type NoteView } from "./booking-notes";
import { callPagePath, callPhase, type CallPhase, joinWindow } from "./booking-video";

export type BookingView = {
  id: string;
  sessionTypeId: string;
  sessionName: string;
  mentorId: string;
  mentorName: string;
  studentId: string;
  studentName: string;
  startAt: string;
  endAt: string;
  status: BookingStatus;
  paidWith: BookingRecord["paidWith"];
  orderId: string | null;
  reschedules: number;
  cancelledBy: BookingRecord["cancelledBy"];
  rating: number | null;
};

async function toViews(bookings: BookingRecord[]): Promise<BookingView[]> {
  const ids = [...new Set(bookings.flatMap((booking) => [booking.mentorId, booking.studentId]))];
  const users = await UserModel.find({ _id: op({ $in: ids }) }, { name: 1 }).lean();
  const names = new Map(users.map((user) => [user._id, user.name]));
  return bookings.map((booking) => ({
    id: booking._id,
    sessionTypeId: booking.sessionTypeId,
    sessionName: booking.sessionName,
    mentorId: booking.mentorId,
    mentorName: names.get(booking.mentorId) ?? "",
    studentId: booking.studentId,
    studentName: names.get(booking.studentId) ?? "",
    startAt: booking.startAt.toISOString(),
    endAt: booking.endAt.toISOString(),
    status: booking.status,
    paidWith: booking.paidWith,
    orderId: booking.orderId,
    reschedules: booking.reschedules,
    cancelledBy: booking.cancelledBy,
    rating: booking.rating,
  }));
}

/** The student's (or a parent's) own bookings. */
export async function listOwnBookings(user: SessionUser): Promise<BookingView[]> {
  return toViews(await BookingModel.find({ $or: [{ studentId: user.id }, { bookedBy: user.id }] }).sort({ startAt: -1 }).limit(200).lean());
}

export async function listMentorBookings(user: SessionUser, when: "upcoming" | "past", now: Date): Promise<BookingView[]> {
  const filter = when === "upcoming" ? { startAt: op({ $gte: new Date(now.getTime() - 2 * 3_600_000) }) } : { startAt: op({ $lt: now }) };
  return toViews(await BookingModel.find({ mentorId: user.id, ...filter }).sort({ startAt: when === "upcoming" ? 1 : -1 }).limit(200).lean());
}

export async function listAllBookings(status: BookingStatus | null): Promise<BookingView[]> {
  return toViews(await BookingModel.find(status ? { status } : {}).sort({ startAt: -1 }).limit(200).lean());
}

/** The mentor's students: everyone with a booking, newest first. */
export async function listMentorStudents(user: SessionUser): Promise<{ id: string; name: string; sessions: number; lastAt: string }[]> {
  const held: BookingStatus[] = ["confirmed", "completed", "no_show"];
  const bookings = await BookingModel.find({ mentorId: user.id, status: op({ $in: held }) }, { studentId: 1, startAt: 1 }).sort({ startAt: -1 }).lean();
  const byStudent = new Map<string, { sessions: number; lastAt: Date }>();
  for (const booking of bookings) {
    const entry = byStudent.get(booking.studentId) ?? { sessions: 0, lastAt: booking.startAt };
    entry.sessions += 1;
    byStudent.set(booking.studentId, entry);
  }
  const users = await UserModel.find({ _id: op({ $in: [...byStudent.keys()] }) }, { name: 1 }).lean();
  return users.map((student) => ({ id: student._id, name: student.name, sessions: byStudent.get(student._id)?.sessions ?? 0, lastAt: byStudent.get(student._id)?.lastAt.toISOString() ?? "" }));
}

/** The viewer's own time zone from their profile, for showing times (default Pakistan). */
export async function viewerTimeZone(userId: string): Promise<string> {
  const profile = await BookingModel.db.collection<{ _id: string; timeZone?: string | null }>("profiles").findOne({ _id: userId }, { projection: { timeZone: 1 } });
  const mentor = profile?.timeZone ? null : await BookingModel.db.collection<{ _id: string; timeZone?: string }>("mentorProfiles").findOne({ _id: userId }, { projection: { timeZone: 1 } });
  return profile?.timeZone ?? mentor?.timeZone ?? "Asia/Karachi";
}

/** BOOK-05: the booking page's video box. Null when the session has no call (not confirmed). */
export type BookingVideo = { phase: CallPhase; opensAt: string; closesAt: string };

export type BookingDetail = BookingView & { video: BookingVideo | null; note: NoteView | null; isMentor: boolean; isStudentSide: boolean };

/** BOOK-05: one booking for a participant; the video box only once confirmed. Anyone else: null (404). */
export async function getBookingDetail(user: SessionUser, bookingId: string, now: Date): Promise<BookingDetail | null> {
  const booking = await findBookingFor(user, bookingId);
  if (!booking) return null;
  const [view] = await toViews([booking]);
  if (!view) return null;
  return {
    ...view,
    video: booking.status === "confirmed" || booking.status === "completed" || booking.status === "no_show"
      ? { phase: booking.status === "confirmed" ? callPhase(booking, now) : "after", opensAt: joinWindow(booking).opensAt.toISOString(), closesAt: joinWindow(booking).closesAt.toISOString() }
      : null,
    note: await latestNoteFor(user, booking),
    isMentor: booking.mentorId === user.id,
    isStudentSide: booking.studentId === user.id || booking.bookedBy === user.id,
  };
}

const icsSchema = z.object({ id: z.uuid() });

function icsDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function icsText(value: string): string {
  return value.replace(/[\\;,]/g, (match) => `\\${match}`).replace(/\r?\n/g, "\\n");
}

/** BOOK-05: GET /api/v1/bookings/ics?id=…: a calendar file in UTC, for participants only. */
export const bookingIcsDefinition = {
  name: "bookings.ics",
  access: { kind: "authenticated" },
  input: icsSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const booking = await findBookingFor(user, input.id);
    if (!booking || booking.status !== "confirmed") throw new AppError("NOT_FOUND", "Booking not found.");
    const now = ctx.deps.clock.now();
    const callUrl = `${ctx.deps.env.appUrl}${callPagePath(booking, user.id)}`;
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Admission Architect//Bookings//EN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${booking._id}@admission-architect`,
      `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(booking.startAt)}`,
      `DTEND:${icsDate(booking.endAt)}`,
      `SUMMARY:${icsText(`Admission Architect: ${booking.sessionName}`)}`,
      `DESCRIPTION:${icsText(`Join the video call: ${callUrl}`)}`,
      `URL:${callUrl}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    return { text: `${lines.join("\r\n")}\r\n` };
  },
} satisfies GuardDefinition<typeof icsSchema, { text: string }>;
