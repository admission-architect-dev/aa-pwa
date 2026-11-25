import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import { LAB_LANGUAGES, type LabLanguage, MODULE_KINDS, type ModuleKind, SESSION_STATUSES, type SessionStatus } from "../constants";
import type { RoomState } from "../room-protocol";

/** LAB-01: one module in a programme's learning space. Locked until `unlockAt` (UTC). */
export type LabModuleRecord = {
  _id: string;
  programmeId: string;
  week: number;
  order: number;
  title: string;
  kind: ModuleKind;
  body: string;
  videoUrl: string | null;
  unlockAt: Date;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

const moduleSchema = new Schema<LabModuleRecord>(
  {
    _id: ID_FIELD,
    programmeId: { type: String, required: true },
    week: { type: Number, required: true },
    order: { type: Number, default: 0 },
    title: { type: String, required: true },
    kind: { type: String, required: true, enum: MODULE_KINDS },
    body: { type: String, default: "" },
    videoUrl: { type: String, default: null },
    unlockAt: { type: Date, required: true },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "labModules", versionKey: false, strict: true },
);
moduleSchema.index({ programmeId: 1, week: 1, order: 1 });

export const LabModuleModel = defineModel<LabModuleRecord>("LabModule", moduleSchema);

export type TimelineEntry = { userId: string; version: number; at: Date };
export type ChatEntry = { id: string; userId: string; text: string; at: Date };
export type PollRecord = { id: string; question: string; options: string[]; answers: { userId: string; answer: string; at: Date }[]; open: boolean };

/** A live interactive session (SRD 4.19 workflow). */
export type LabSessionRecord = {
  _id: string;
  programmeId: string;
  title: string;
  startAt: Date;
  endAt: Date;
  language: LabLanguage;
  starterCode: string;
  checkpoints: { title: string; code: string }[];
  /** Approach A: the video call happens in Zoom, Meet or Jitsi at this link. */
  meetingUrl: string | null;
  recordingUrl: string | null;
  status: SessionStatus;
  state: RoomState;
  /** LAB-07: who wrote each accepted version. */
  timeline: TimelineEntry[];
  chat: ChatEntry[];
  polls: PollRecord[];
  /** LAB-09 moderation. */
  chatMuted: boolean;
  locked: boolean;
  removed: string[];
  attendanceRecorded: boolean;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  endedAt: Date | null;
};

const sessionSchema = new Schema<LabSessionRecord>(
  {
    _id: ID_FIELD,
    programmeId: { type: String, required: true },
    title: { type: String, required: true },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    language: { type: String, required: true, enum: LAB_LANGUAGES },
    starterCode: { type: String, default: "" },
    checkpoints: { type: [new Schema({ title: String, code: String }, { _id: false })], default: [] },
    meetingUrl: { type: String, default: null },
    recordingUrl: { type: String, default: null },
    status: { type: String, required: true, enum: SESSION_STATUSES },
    state: { type: Schema.Types.Mixed, required: true },
    timeline: { type: [new Schema({ userId: String, version: Number, at: Date }, { _id: false })], default: [] },
    chat: { type: [new Schema({ id: String, userId: String, text: String, at: Date }, { _id: false })], default: [] },
    polls: {
      type: [new Schema({ id: String, question: String, options: [String], answers: [new Schema({ userId: String, answer: String, at: Date }, { _id: false })], open: Boolean }, { _id: false })],
      default: [],
    },
    chatMuted: { type: Boolean, default: false },
    locked: { type: Boolean, default: false },
    removed: { type: [String], default: [] },
    attendanceRecorded: { type: Boolean, default: false },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
  },
  { collection: "labSessions", versionKey: false, strict: true, minimize: false },
);
sessionSchema.index({ programmeId: 1, startAt: 1 });
sessionSchema.index({ status: 1, endAt: 1 });

export const LabSessionModel = defineModel<LabSessionRecord>("LabSession", sessionSchema);

/** LAB-06: minute buckets with a heartbeat (_id = sessionId:userId). */
export type LabPresenceRecord = { _id: string; sessionId: string; userId: string; minutes: number[] };

const presenceSchema = new Schema<LabPresenceRecord>(
  { _id: { type: String, required: true }, sessionId: { type: String, required: true }, userId: { type: String, required: true }, minutes: { type: [Number], default: [] } },
  { collection: "labPresence", versionKey: false, strict: true },
);
presenceSchema.index({ sessionId: 1 });

export const LabPresenceModel = defineModel<LabPresenceRecord>("LabPresence", presenceSchema);

/** LAB-04: one student's private practice copy (_id = sessionId:userId). */
export type LabPracticeRecord = { _id: string; sessionId: string; userId: string; code: string; updatedAt: Date };

const practiceSchema = new Schema<LabPracticeRecord>(
  { _id: { type: String, required: true }, sessionId: { type: String, required: true }, userId: { type: String, required: true }, code: { type: String, default: "" }, updatedAt: { type: Date, required: true } },
  { collection: "labPractice", versionKey: false, strict: true },
);
practiceSchema.index({ sessionId: 1 });

export const LabPracticeModel = defineModel<LabPracticeRecord>("LabPractice", practiceSchema);
