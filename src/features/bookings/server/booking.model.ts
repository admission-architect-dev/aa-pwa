import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import { BOOKING_STATUSES, type BookingStatus } from "../constants/booking.constants";

/** A mentor's public profile and weekly availability (rules in their own zone). _id = userId. */
export type MentorProfileRecord = {
  _id: string;
  headline: string;
  bio: string;
  destinations: string[];
  timeZone: string;
  weeklyRules: { weekday: number; start: string; end: string }[];
  timeOff: { start: Date; end: Date; note: string | null }[];
  /** Shown to students only when true (Admin approves). */
  listed: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const mentorProfileSchema = new Schema<MentorProfileRecord>(
  {
    _id: { type: String, required: true },
    headline: { type: String, default: "" },
    bio: { type: String, default: "" },
    destinations: { type: [String], default: [] },
    timeZone: { type: String, required: true, default: "Asia/Karachi" },
    weeklyRules: { type: [new Schema({ weekday: Number, start: String, end: String }, { _id: false })], default: [] },
    timeOff: { type: [new Schema({ start: Date, end: Date, note: { type: String, default: null } }, { _id: false })], default: [] },
    listed: { type: Boolean, required: true, default: false },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "mentorProfiles", versionKey: false, strict: true },
);
mentorProfileSchema.index({ listed: 1 });

export const MentorProfileModel = defineModel<MentorProfileRecord>("MentorProfile", mentorProfileSchema);

/** SRD 4.4 step 1: what can be booked, for how long, and with which product (or free). */
export type SessionTypeRecord = {
  _id: string;
  name: string;
  description: string;
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
  /** PAY product (type "session", granting one mentor_session credit); null for free sessions. */
  productId: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const sessionTypeSchema = new Schema<SessionTypeRecord>(
  {
    _id: ID_FIELD,
    name: { type: String, required: true },
    description: { type: String, default: "" },
    durationMinutes: { type: Number, required: true },
    bufferBeforeMinutes: { type: Number, required: true, default: 0 },
    bufferAfterMinutes: { type: Number, required: true, default: 0 },
    minNoticeHours: { type: Number, required: true, default: 12 },
    maxAdvanceDays: { type: Number, required: true, default: 60 },
    productId: { type: String, default: null },
    active: { type: Boolean, required: true, default: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "sessionTypes", versionKey: false, strict: true },
);

export const SessionTypeModel = defineModel<SessionTypeRecord>("SessionType", sessionTypeSchema);

export type BookingRecord = {
  _id: string;
  mentorId: string;
  studentId: string;
  /** Who started the booking (a parent can book for a child). */
  bookedBy: string;
  sessionTypeId: string;
  sessionName: string;
  startAt: Date;
  endAt: Date;
  blockStart: Date;
  blockEnd: Date;
  status: BookingStatus;
  /** "order": paid through checkout; "credit": a package credit; "free": no payment. */
  paidWith: "order" | "credit" | "free";
  orderId: string | null;
  /** The credit used (returned on an in-policy cancellation, BOOK-08). */
  entitlementId: string | null;
  holdExpiresAt: Date | null;
  /**
   * Legacy: the Jitsi link of bookings confirmed before Daily (Dec 2026). New bookings leave it
   * null and use dailyRoomName; old confirmed ones keep working through it.
   */
  meetingUrl: string | null;
  /** BOOK-05: the private Daily room, named when the booking is confirmed (random part, not guessable from the URL). */
  dailyRoomName: string | null;
  reschedules: number;
  idempotencyKey: string;
  cancelledBy: "student" | "mentor" | "admin" | "system" | null;
  cancelledAt: Date | null;
  reminder24SentAt: Date | null;
  reminder1SentAt: Date | null;
  rating: number | null;
  ratingComment: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const bookingSchema = new Schema<BookingRecord>(
  {
    _id: ID_FIELD,
    mentorId: { type: String, required: true },
    studentId: { type: String, required: true },
    bookedBy: { type: String, required: true },
    sessionTypeId: { type: String, required: true },
    sessionName: { type: String, required: true },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    blockStart: { type: Date, required: true },
    blockEnd: { type: Date, required: true },
    status: { type: String, required: true, enum: BOOKING_STATUSES },
    paidWith: { type: String, required: true, enum: ["order", "credit", "free"] },
    orderId: { type: String, default: null },
    entitlementId: { type: String, default: null },
    holdExpiresAt: { type: Date, default: null },
    meetingUrl: { type: String, default: null },
    dailyRoomName: { type: String, default: null },
    reschedules: { type: Number, required: true, default: 0 },
    idempotencyKey: { type: String, required: true },
    cancelledBy: { type: String, enum: ["student", "mentor", "admin", "system", null], default: null },
    cancelledAt: { type: Date, default: null },
    reminder24SentAt: { type: Date, default: null },
    reminder1SentAt: { type: Date, default: null },
    rating: { type: Number, default: null },
    ratingComment: { type: String, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "bookings", versionKey: false, strict: true },
);
bookingSchema.index({ bookedBy: 1, idempotencyKey: 1 }, { unique: true });
bookingSchema.index({ studentId: 1, startAt: -1 });
bookingSchema.index({ mentorId: 1, startAt: 1 });
bookingSchema.index({ status: 1, holdExpiresAt: 1 });
bookingSchema.index({ status: 1, startAt: 1 });
bookingSchema.index({ orderId: 1 });

export const BookingModel = defineModel<BookingRecord>("Booking", bookingSchema);

/**
 * BOOK-02: one row per mentor and 15-minute cell a booking occupies. The
 * unique _id ("<mentor>:<ISO cell>") makes a second booking of overlapping time
 * fail at the database, whatever the session lengths and buffers.
 */
export type BookingLockRecord = { _id: string; bookingId: string; mentorId: string };

const bookingLockSchema = new Schema<BookingLockRecord>(
  {
    _id: { type: String, required: true },
    bookingId: { type: String, required: true },
    mentorId: { type: String, required: true },
  },
  { collection: "bookingLocks", versionKey: false, strict: true },
);
bookingLockSchema.index({ bookingId: 1 });

export const BookingLockModel = defineModel<BookingLockRecord>("BookingLock", bookingLockSchema);

/** BOOK-07 session notes, versioned. */
export type BookingNoteRecord = {
  _id: string;
  bookingId: string;
  version: number;
  body: string;
  actionItems: string[];
  private: boolean;
  authorId: string;
  createdAt: Date;
  updatedAt: Date;
};

const bookingNoteSchema = new Schema<BookingNoteRecord>(
  {
    _id: ID_FIELD,
    bookingId: { type: String, required: true },
    version: { type: Number, required: true },
    body: { type: String, required: true },
    actionItems: { type: [String], default: [] },
    private: { type: Boolean, required: true, default: false },
    authorId: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "bookingNotes", versionKey: false, strict: true },
);
bookingNoteSchema.index({ bookingId: 1, version: 1 }, { unique: true });

export const BookingNoteModel = defineModel<BookingNoteRecord>("BookingNote", bookingNoteSchema);
