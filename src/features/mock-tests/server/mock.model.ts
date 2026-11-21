import { Schema } from "mongoose";

import type { LeadUtm } from "@/features/leads/server/lead.model";
import { BASE_SCHEMA_OPTIONS, ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import {
  MOCK_ATTEMPT_STATUSES,
  MOCK_FORM_STATUSES,
  MOCK_ITEM_ORIGINS,
  MOCK_ITEM_TYPES,
  type MockAttemptStatus,
  type MockFormStatus,
  type MockItemOrigin,
  type MockItemType,
} from "../constants/mock.constants";
import type { AttemptScore } from "../utils/score";

/** One version of a question. Versions are never edited (MOCK-01). */
export type MockItem = {
  _id: string;
  itemKey: string;
  version: number;
  type: MockItemType;
  stem: string;
  options: string[];
  /** Server only until an account claims a submitted attempt (MOCK-02). */
  accepted: string[];
  explanation: string;
  origin: MockItemOrigin;
  createdAt: Date;
  updatedAt: Date;
};

const itemSchema = new Schema<MockItem>(
  {
    _id: ID_FIELD,
    itemKey: { type: String, required: true },
    version: { type: Number, required: true },
    type: { type: String, required: true, enum: MOCK_ITEM_TYPES },
    stem: { type: String, required: true },
    options: { type: [String], default: [] },
    accepted: { type: [String], required: true },
    explanation: { type: String, required: true },
    origin: { type: String, required: true, enum: MOCK_ITEM_ORIGINS },
  },
  { ...BASE_SCHEMA_OPTIONS, collection: "mockItems" },
);
itemSchema.index({ itemKey: 1, version: 1 }, { unique: true });
export const MockItemModel = defineModel<MockItem>("MockItem", itemSchema);

/** A fixed test paper. Its content never changes; a correction is a new version. */
export type MockForm = {
  _id: string;
  formKey: string;
  version: number;
  status: MockFormStatus;
  title: string;
  passage: { title: string; paragraphs: string[] };
  itemIds: string[];
  /** Detects a reload of identical content. */
  contentHash: string;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const formSchema = new Schema<MockForm>(
  {
    _id: ID_FIELD,
    formKey: { type: String, required: true },
    version: { type: Number, required: true },
    status: { type: String, required: true, enum: MOCK_FORM_STATUSES },
    title: { type: String, required: true },
    passage: { type: new Schema({ title: { type: String, required: true }, paragraphs: { type: [String], required: true } }, { _id: false }), required: true },
    itemIds: { type: [String], required: true },
    contentHash: { type: String, required: true },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
  },
  { ...BASE_SCHEMA_OPTIONS, collection: "mockForms" },
);
formSchema.index({ formKey: 1, version: 1 }, { unique: true });
formSchema.index({ formKey: 1 }, { unique: true, partialFilterExpression: { status: "live" }, name: "one_live_form" });
export const MockFormModel = defineModel<MockForm>("MockForm", formSchema);

export type MockAnswer = { itemId: string; value: string; seq: number };

export type MockAttempt = {
  _id: string;
  formId: string;
  formKey: string;
  /** SHA-256 of the guest's cookie token. The token itself is never stored. */
  tokenHash: string | null;
  userId: string | null;
  status: MockAttemptStatus;
  startedAt: Date;
  /** From the app clock; the browser's timer is display only (MOCK-03). */
  deadlineAt: Date;
  answers: MockAnswer[];
  /** Goes up with every stored answer, so a score can't miss a save that landed during submit. */
  answersRev: number;
  score: AttemptScore | null;
  submittedAt: Date | null;
  claimedAt: Date | null;
  /** Unclaimed guest attempts are removed after this; null once owned by an account. */
  deleteAfter: Date | null;
  utm: LeadUtm;
  createdAt: Date;
  updatedAt: Date;
};

const attemptSchema = new Schema<MockAttempt>(
  {
    _id: ID_FIELD,
    formId: { type: String, required: true },
    formKey: { type: String, required: true },
    tokenHash: { type: String, default: null },
    userId: { type: String, default: null },
    status: { type: String, required: true, enum: MOCK_ATTEMPT_STATUSES },
    startedAt: { type: Date, required: true },
    deadlineAt: { type: Date, required: true },
    answers: {
      type: [new Schema<MockAnswer>({ itemId: { type: String, required: true }, value: { type: String, default: "" }, seq: { type: Number, required: true } }, { _id: false })],
      default: [],
    },
    answersRev: { type: Number, required: true, default: 0 },
    score: { type: Schema.Types.Mixed, default: null },
    submittedAt: { type: Date, default: null },
    claimedAt: { type: Date, default: null },
    deleteAfter: { type: Date, default: null },
    utm: {
      type: new Schema<LeadUtm>({ source: { type: String, default: null }, medium: { type: String, default: null }, campaign: { type: String, default: null } }, { _id: false }),
      default: () => ({ source: null, medium: null, campaign: null }),
    },
  },
  { ...BASE_SCHEMA_OPTIONS, collection: "mockAttempts" },
);
attemptSchema.index({ tokenHash: 1 }, { unique: true, partialFilterExpression: { tokenHash: { $type: "string" } } });
// MOCK-08: one sample attempt per account, even with parallel requests.
attemptSchema.index({ userId: 1, formKey: 1 }, { unique: true, partialFilterExpression: { userId: { $type: "string" } } });
attemptSchema.index({ deleteAfter: 1 }, { partialFilterExpression: { deleteAfter: { $type: "date" } } });
export const MockAttemptModel = defineModel<MockAttempt>("MockAttempt", attemptSchema);
