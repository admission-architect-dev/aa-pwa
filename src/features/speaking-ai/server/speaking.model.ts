import { Schema } from "mongoose";

import type { Origin } from "@/features/mock-engine/constants/engine.constants";
import { ORIGIN_LIST } from "@/features/mock-engine/constants/engine.constants";
import type { TranscribedWord } from "@/lib/ai/speech";
import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import type { SpeechFeatures } from "../speech-features";

/** SPEAK step 1: the reviewed prompt bank (Part 1 topics, Part 2 cue cards, Part 3 discussions). */
export type SpeakingPromptRecord = {
  _id: string;
  part: 1 | 2 | 3;
  topic: string;
  /** Parts 1 and 3: the questions. Part 2: the cue card's main task. */
  questions: string[];
  /** Part 2: "You should say:" points. */
  points: string[];
  status: "draft" | "live" | "retired";
  origin: Origin;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

const promptSchema = new Schema<SpeakingPromptRecord>(
  {
    _id: ID_FIELD,
    part: { type: Number, required: true, enum: [1, 2, 3] },
    topic: { type: String, required: true },
    questions: { type: [String], default: [] },
    points: { type: [String], default: [] },
    status: { type: String, required: true, enum: ["draft", "live", "retired"] },
    origin: { type: String, required: true, enum: ORIGIN_LIST },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "speakingPrompts", versionKey: false, strict: true },
);
promptSchema.index({ part: 1, status: 1 });

export const SpeakingPromptModel = defineModel<SpeakingPromptRecord>("SpeakingPrompt", promptSchema);

export type AnswerStatus = "none" | "uploaded" | "queued" | "transcribing" | "done" | "failed";

export type SpeakingItem = {
  key: string;
  part: 1 | 2 | 3;
  prompt: string;
  points: string[];
  maxSeconds: number;
  fileId: string | null;
  mime: string | null;
  status: AnswerStatus;
  transcript: string | null;
  words: TranscribedWord[];
  language: string | null;
  durationSeconds: number | null;
  features: SpeechFeatures | null;
};

export type SpeakingResult = {
  criteria: { name: string; band: number; feedback: string }[];
  overall: number | null;
  /** No pronunciation-assessment service yet: the pronunciation band is labelled indicative. */
  pronunciationIndicative: boolean;
  examples: { original: string; improved: string }[];
  noScoreReason: "not_enough_speech" | "not_english" | null;
};

export type SpeakingAttemptRecord = {
  _id: string;
  userId: string;
  mode: "full" | "part2";
  /** SPEAK-02: recording → queued → transcribing → scoring → done / failed / no_score. */
  status: "recording" | "queued" | "transcribing" | "scoring" | "done" | "failed" | "no_score";
  items: SpeakingItem[];
  /** The uploaded beta test this belongs to: its own Parts 1, 2 and 3, and nothing saved to the profile. */
  formId: string | null;
  /** One attempt per person per uploaded test; cleared if our scoring fails, so they can try again. */
  freeKey: string | null;
  quotaKey: string;
  tries: number;
  nextAttemptAt: Date | null;
  lockedUntil: Date | null;
  result: SpeakingResult | null;
  audioDeletedAt: Date | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const itemSchema = new Schema<SpeakingItem>(
  {
    key: String,
    part: Number,
    prompt: String,
    points: [String],
    maxSeconds: Number,
    fileId: { type: String, default: null },
    mime: { type: String, default: null },
    status: { type: String, enum: ["none", "uploaded", "queued", "transcribing", "done", "failed"] },
    transcript: { type: String, default: null },
    words: { type: [new Schema({ word: String, start: Number, end: Number }, { _id: false })], default: [] },
    language: { type: String, default: null },
    durationSeconds: { type: Number, default: null },
    features: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false },
);

const attemptSchema = new Schema<SpeakingAttemptRecord>(
  {
    _id: ID_FIELD,
    userId: { type: String, required: true },
    mode: { type: String, required: true, enum: ["full", "part2"] },
    status: { type: String, required: true, enum: ["recording", "queued", "transcribing", "scoring", "done", "failed", "no_score"] },
    items: { type: [itemSchema], default: [] },
    formId: { type: String, default: null },
    freeKey: { type: String, default: null },
    quotaKey: { type: String, required: true },
    tries: { type: Number, required: true, default: 0 },
    nextAttemptAt: { type: Date, default: null },
    lockedUntil: { type: Date, default: null },
    result: { type: Schema.Types.Mixed, default: null },
    audioDeletedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "speakingAttempts", versionKey: false, strict: true },
);
attemptSchema.index({ userId: 1, _id: -1 });
attemptSchema.index({ freeKey: 1 }, { unique: true, partialFilterExpression: { freeKey: { $type: "string" } } });
attemptSchema.index({ status: 1, nextAttemptAt: 1 });
attemptSchema.index({ audioDeletedAt: 1, createdAt: 1 });

export const SpeakingAttemptModel = defineModel<SpeakingAttemptRecord>("SpeakingAttempt", attemptSchema);

/** SPEAK-06: tests started per person per UTC day. _id = "<user>:<mode>:<day>". */
export type SpeakingQuotaRecord = { _id: string; userId: string; count: number; expiresAt: Date };

const quotaSchema = new Schema<SpeakingQuotaRecord>(
  { _id: { type: String, required: true }, userId: { type: String, required: true }, count: { type: Number, required: true }, expiresAt: { type: Date, required: true } },
  { collection: "speakingQuota", versionKey: false, strict: true },
);
quotaSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SpeakingQuotaModel = defineModel<SpeakingQuotaRecord>("SpeakingQuota", quotaSchema);
