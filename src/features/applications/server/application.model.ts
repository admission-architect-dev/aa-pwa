import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import { APPLICATION_STATUSES, type ApplicationRoute, type ApplicationStatus, ROUTES } from "../constants";

/** APP-02: one checklist line; `approved*` is set by a counsellor only. */
export type ChecklistLine = { typeKey: string; slot: number; title: string; approvedBy: string | null; approvedAt: Date | null };

/** APP-01: one university application. */
export type ApplicationRecord = {
  _id: string;
  studentId: string;
  universityName: string;
  courseName: string;
  /** The finder course it came from, if any. */
  courseId: string | null;
  country: string;
  intake: { month: number; year: number };
  route: ApplicationRoute;
  /** YYYY-MM-DD, and the moment it ends (23:59 Pakistan time) for reminders. */
  deadline: string | null;
  deadlineAt: Date | null;
  /** The deadline had already passed when it was entered (an import). */
  deadlineFlagged: boolean;
  status: ApplicationStatus;
  history: { status: ApplicationStatus; at: Date; by: string }[];
  feePaid: { amountMinor: number; currency: string } | null;
  decisionNote: string;
  checklist: ChecklistLine[];
  /** APP-03: thresholds already handled, so a restart never sends one twice. */
  remindersSent: number[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

const applicationSchema = new Schema<ApplicationRecord>(
  {
    _id: ID_FIELD,
    studentId: { type: String, required: true },
    universityName: { type: String, required: true },
    courseName: { type: String, required: true },
    courseId: { type: String, default: null },
    country: { type: String, required: true },
    intake: { type: new Schema({ month: Number, year: Number }, { _id: false }), required: true },
    route: { type: String, required: true, enum: ROUTES },
    deadline: { type: String, default: null },
    deadlineAt: { type: Date, default: null },
    deadlineFlagged: { type: Boolean, default: false },
    status: { type: String, required: true, enum: APPLICATION_STATUSES },
    history: { type: [new Schema({ status: String, at: Date, by: String }, { _id: false })], default: [] },
    feePaid: { type: new Schema({ amountMinor: Number, currency: String }, { _id: false }), default: null },
    decisionNote: { type: String, default: "" },
    checklist: {
      type: [new Schema({ typeKey: String, slot: Number, title: String, approvedBy: { type: String, default: null }, approvedAt: { type: Date, default: null } }, { _id: false })],
      default: [],
    },
    remindersSent: { type: [Number], default: [] },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "applications", versionKey: false, strict: true },
);
applicationSchema.index({ studentId: 1, deadlineAt: 1 });
applicationSchema.index({ status: 1, deadlineAt: 1 });

export const ApplicationModel = defineModel<ApplicationRecord>("Application", applicationSchema);

/** APP-04: one private calendar feed per person (_id = userId); only the token's hash is kept. */
export type CalendarFeedRecord = { _id: string; tokenHash: string; createdAt: Date };

const calendarFeedSchema = new Schema<CalendarFeedRecord>(
  { _id: { type: String, required: true }, tokenHash: { type: String, required: true }, createdAt: { type: Date, required: true } },
  { collection: "calendarFeeds", versionKey: false, strict: true },
);
calendarFeedSchema.index({ tokenHash: 1 }, { unique: true });

export const CalendarFeedModel = defineModel<CalendarFeedRecord>("CalendarFeed", calendarFeedSchema);
