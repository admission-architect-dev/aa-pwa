import "server-only";

import { randomBytes } from "node:crypto";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { GuardianLinkModel } from "@/lib/auth/guardian.model";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { AppError } from "@/lib/errors/app-error";
import type { ServerDeps } from "@/lib/server-deps";
import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";
import { type DailyRoomProperties, dailyFor, dailyRoomUrl } from "@/lib/video/daily";

import { BookingModel, type BookingRecord } from "./booking.model";

/**
 * BOOK-05 video calls on our own site (Daily Prebuilt). The API key stays in src/lib/video;
 * browsers get a meeting token for one room, made per person when they join.
 */

/** The call opens 10 minutes before the start and closes 30 minutes after the end. */
export const JOIN_OPENS_BEFORE_MINUTES = 10;
export const JOIN_CLOSES_AFTER_MINUTES = 30;
/** Mentor sessions are one-to-one. */
const MAX_PARTICIPANTS = 2;

type VideoDeps = Pick<ServerDeps, "env" | "clock" | "daily">;
type Timed = Pick<BookingRecord, "startAt" | "endAt">;

export function joinWindow(booking: Timed): { opensAt: Date; closesAt: Date } {
  return {
    opensAt: new Date(booking.startAt.getTime() - JOIN_OPENS_BEFORE_MINUTES * MINUTE_MS),
    closesAt: new Date(booking.endAt.getTime() + JOIN_CLOSES_AFTER_MINUTES * MINUTE_MS),
  };
}

export type CallPhase = "before" | "open" | "after";

/** Where now falls against the join window (inclusive at both edges). */
export function callPhase(booking: Timed, now: Date): CallPhase {
  const { opensAt, closesAt } = joinWindow(booking);
  if (now < opensAt) return "before";
  if (now > closesAt) return "after";
  return "open";
}

/** "aa-" + the booking id's first block + 24 random hex characters: tied to the booking, but not guessable from its URL. */
export function newDailyRoomName(bookingId: string): string {
  return `aa-${bookingId.slice(0, 8)}-${randomBytes(12).toString("hex")}`;
}

/** The room expires (and everyone is removed) when the join window closes. */
export function roomPropertiesFor(booking: Timed): DailyRoomProperties {
  return {
    exp: Math.floor(joinWindow(booking).closesAt.getTime() / 1000),
    eject_at_room_exp: true,
    enable_prejoin_ui: true,
    enable_knocking: false,
    enable_screenshare: true,
    // Off: Daily Prebuilt's chat offers everyone a "Download chat" button, and no setting hides only
    // that. We promise "Private · not recorded" and some students are under 18 (QA, 15 Dec 2026).
    enable_chat: false,
    start_video_off: false,
    max_participants: MAX_PARTICIPANTS,
  };
}

function logVideoProblem(event: string, bookingId: string, error: unknown) {
  // The DailyError message holds a status and Daily's code only, never the key or the token.
  console.error(JSON.stringify({ level: "error", event, bookingId, error: error instanceof Error ? error.message : "unknown" }));
}

/**
 * After a booking is confirmed: makes its room. Best effort. If Daily is down or not set up,
 * the booking stays confirmed and the room is made when the first person joins.
 */
export async function provisionRoom(bookingId: string, deps: VideoDeps): Promise<void> {
  const daily = dailyFor(deps);
  if (!daily) return;
  try {
    const booking = await BookingModel.findById(bookingId, { status: 1, dailyRoomName: 1, startAt: 1, endAt: 1 }).lean();
    if (!booking || booking.status !== "confirmed" || !booking.dailyRoomName) return;
    await daily.upsertRoom(booking.dailyRoomName, roomPropertiesFor(booking));
  } catch (error) {
    logVideoProblem("booking.video_room_failed", bookingId, error);
  }
}

/** After a cancellation: deletes the room so nobody can use it. Best effort; it expires anyway. */
export async function removeRoom(booking: Pick<BookingRecord, "_id" | "dailyRoomName">, deps: VideoDeps): Promise<void> {
  const daily = dailyFor(deps);
  if (!daily || !booking.dailyRoomName) return;
  try {
    await daily.deleteRoom(booking.dailyRoomName);
  } catch (error) {
    logVideoProblem("booking.video_room_delete_failed", booking._id, error);
  }
}

/** The internal call page for this person (the .ics and calendar feed point here, never at Daily). */
export function callPagePath(booking: Pick<BookingRecord, "_id" | "mentorId">, viewerId: string): string {
  return booking.mentorId === viewerId ? `/mentor/bookings/${booking._id}/call` : `/mentorship/${booking._id}/call`;
}

// ─── Who may join (RBAC-02) ────────────────────────────────────────────────

export type CallRole = "student" | "guardian" | "mentor";

/** The booking's student, whoever booked it, the student's accepted guardian, or its mentor. Staff are not in the call. */
export async function callRoleFor(user: SessionUser, booking: Pick<BookingRecord, "studentId" | "bookedBy" | "mentorId">): Promise<CallRole | null> {
  if (booking.mentorId === user.id) return "mentor";
  if (booking.studentId === user.id) return "student";
  if (booking.bookedBy === user.id) return "guardian";
  const link = await GuardianLinkModel.exists({ guardianId: user.id, studentId: booking.studentId, status: "accepted" });
  return link ? "guardian" : null;
}

export type CallView = {
  bookingId: string;
  sessionName: string;
  /** The mentor's name for the student side; the student's name for the mentor. */
  otherName: string;
  role: CallRole;
  startAt: string;
  endAt: string;
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
  /** "cancelled": cancelled, refunded or never confirmed; "ended": marked completed or no-show. */
  state: CallPhase | "cancelled" | "ended";
  /** A Jitsi link from before Daily, for bookings confirmed with one. */
  legacyMeetingUrl: string | null;
};

const ENDED: BookingRecord["status"][] = ["completed", "no_show"];

/** The call page's data, without a token. Null (404) for anyone who isn't in the call. */
export async function getCallView(user: SessionUser, bookingId: string, now: Date): Promise<CallView | null> {
  if (!z.uuid().safeParse(bookingId).success) return null;
  const booking = await BookingModel.findById(bookingId).lean();
  if (!booking) return null;
  const role = await callRoleFor(user, booking);
  if (!role) return null;
  const otherId = role === "mentor" ? booking.studentId : booking.mentorId;
  const other = await UserModel.findById(otherId, { name: 1 }).lean();
  const { opensAt, closesAt } = joinWindow(booking);
  return {
    bookingId: booking._id,
    sessionName: booking.sessionName,
    otherName: other?.name ?? (role === "mentor" ? "your student" : "your mentor"),
    role,
    startAt: booking.startAt.toISOString(),
    endAt: booking.endAt.toISOString(),
    opensAt: opensAt.toISOString(),
    closesAt: closesAt.toISOString(),
    durationMinutes: Math.round((booking.endAt.getTime() - booking.startAt.getTime()) / MINUTE_MS),
    state: ENDED.includes(booking.status) ? "ended" : booking.status !== "confirmed" ? "cancelled" : callPhase(booking, now),
    legacyMeetingUrl: booking.status === "confirmed" && !booking.dailyRoomName ? booking.meetingUrl : null,
  };
}

// ─── Joining ───────────────────────────────────────────────────────────────

const joinSchema = z.object({ bookingId: z.uuid() });

export type JoinCallResult = { roomUrl: string; token: string };

/**
 * A meeting token for this person and this room only, made on the server when they open the
 * call page inside the window. The mentor is the room's owner; nobody else is. The room is made
 * here too if confirming couldn't (Daily was down then).
 */
export const joinCallDefinition = {
  name: "bookings.join-call",
  access: { kind: "authenticated" },
  input: joinSchema,
  rateLimit: { limit: 30, windowMs: HOUR_MS },
  handler: async (input, ctx): Promise<JoinCallResult> => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const booking = await BookingModel.findById(input.bookingId).lean();
    const role = booking ? await callRoleFor(user, booking) : null;
    if (!booking || !role) throw new AppError("NOT_FOUND", "Booking not found.");
    if (booking.status !== "confirmed" || !booking.dailyRoomName) throw new AppError("INVALID_STATE", "This session has no video call here.");
    const phase = callPhase(booking, ctx.deps.clock.now());
    if (phase === "before") throw new AppError("INVALID_STATE", `The video call opens ${JOIN_OPENS_BEFORE_MINUTES} minutes before the start.`);
    if (phase === "after") throw new AppError("INVALID_STATE", "This session has ended.");
    const daily = dailyFor(ctx.deps);
    if (!daily) throw new AppError("DEPENDENCY_UNAVAILABLE", "Video calls aren't set up here yet.");
    const properties = roomPropertiesFor(booking);
    const profile = await UserModel.findById(user.id, { name: 1 }).lean();
    try {
      await daily.upsertRoom(booking.dailyRoomName, properties);
      const token = await daily.createMeetingToken({
        room_name: booking.dailyRoomName,
        user_name: (profile?.name ?? "").trim().slice(0, 60) || (role === "mentor" ? "Mentor" : "Student"),
        is_owner: role === "mentor",
        exp: properties.exp,
        eject_at_token_exp: true,
      });
      return { roomUrl: dailyRoomUrl(ctx.deps.env.dailyDomain ?? "admissionarchitect.daily.co", booking.dailyRoomName), token };
    } catch (error) {
      logVideoProblem("booking.video_join_failed", booking._id, error);
      throw new AppError("DEPENDENCY_UNAVAILABLE", "We couldn't start the video call. Please try again in a minute.");
    }
  },
} satisfies GuardDefinition<typeof joinSchema, JoinCallResult>;
