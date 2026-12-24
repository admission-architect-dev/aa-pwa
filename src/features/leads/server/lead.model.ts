import { Schema } from "mongoose";

import { BASE_SCHEMA_OPTIONS, ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import {
  LEAD_ACTIVITY_TYPES,
  LEAD_DESTINATIONS,
  LEAD_LEVELS,
  LEAD_SOURCES,
  LEAD_STATUSES,
  type LeadActivityType,
  type LeadDestination,
  type LeadLevel,
  type LeadSource,
  type LeadStatus,
} from "../constants/lead.constants";

export type LeadUtm = { source: string | null; medium: string | null; campaign: string | null };

export type Lead = {
  _id: string;
  name: string;
  /** Lower-cased and trimmed. */
  email: string;
  /** Equals `email` on the one current lead for that address; null on older ones (unique index). */
  currentEmail: string | null;
  phone: string | null;
  source: LeadSource;
  destination: LeadDestination;
  level: LeadLevel | null;
  lastMessage: string | null;
  contactConsent: boolean;
  /** Stored separately from service contact (LEAD-04). */
  marketingConsent: boolean;
  marketingConsentUpdatedAt: Date;
  marketingOptedOutAt: Date | null;
  /** First-touch attribution, kept on repeats (LEAD-05). */
  utm: LeadUtm;
  status: LeadStatus;
  lostReason: string | null;
  ownerId: string | null;
  userId: string | null;
  /** From the app clock, never the database clock. */
  slaDueAt: Date;
  slaAlertedAt: Date | null;
  confirmationSentAt: Date | null;
  /** When the team was last emailed about this enquiry (at most once an hour). */
  teamAlertedAt?: Date | null;
  lastSubmittedAt: Date;
  submissionCount: number;
  createdAt: Date;
  updatedAt: Date;
};

const leadSchema = new Schema<Lead>(
  {
    _id: ID_FIELD,
    name: { type: String, required: true },
    email: { type: String, required: true },
    currentEmail: { type: String, default: null },
    phone: { type: String, default: null },
    source: { type: String, required: true, enum: LEAD_SOURCES },
    destination: { type: String, required: true, enum: LEAD_DESTINATIONS },
    level: { type: String, enum: [...LEAD_LEVELS, null], default: null },
    lastMessage: { type: String, default: null },
    contactConsent: { type: Boolean, required: true },
    marketingConsent: { type: Boolean, required: true, default: false },
    marketingConsentUpdatedAt: { type: Date, required: true },
    marketingOptedOutAt: { type: Date, default: null },
    utm: {
      type: new Schema<LeadUtm>(
        { source: { type: String, default: null }, medium: { type: String, default: null }, campaign: { type: String, default: null } },
        { _id: false },
      ),
      default: () => ({ source: null, medium: null, campaign: null }),
    },
    status: { type: String, required: true, enum: LEAD_STATUSES, default: "new" },
    lostReason: { type: String, default: null },
    ownerId: { type: String, default: null },
    userId: { type: String, default: null },
    slaDueAt: { type: Date, required: true },
    slaAlertedAt: { type: Date, default: null },
    confirmationSentAt: { type: Date, default: null },
    teamAlertedAt: { type: Date, default: null },
    lastSubmittedAt: { type: Date, required: true },
    submissionCount: { type: Number, required: true, default: 1 },
  },
  { ...BASE_SCHEMA_OPTIONS, collection: "leads" },
);
// LEAD-02: at most one current lead per email, even with simultaneous submissions.
leadSchema.index({ currentEmail: 1 }, { unique: true, partialFilterExpression: { currentEmail: { $type: "string" } } });
leadSchema.index({ email: 1, createdAt: -1 });
leadSchema.index({ ownerId: 1, _id: -1 });
leadSchema.index({ status: 1, _id: -1 });
leadSchema.index({ status: 1, slaAlertedAt: 1, slaDueAt: 1 });
leadSchema.index({ marketingConsent: 1, _id: 1 });

export const LeadModel = defineModel<Lead>("Lead", leadSchema);

export type LeadActivity = {
  _id: string;
  leadId: string;
  type: LeadActivityType;
  data: Record<string, unknown> | null;
  /** Staff user id; null for the public form and jobs. */
  actorId: string | null;
  createdAt: Date;
};

const leadActivitySchema = new Schema<LeadActivity>(
  {
    _id: ID_FIELD,
    leadId: { type: String, required: true },
    type: { type: String, required: true, enum: LEAD_ACTIVITY_TYPES },
    data: { type: Schema.Types.Mixed, default: null },
    actorId: { type: String, default: null },
    createdAt: { type: Date, required: true },
  },
  { collection: "leadActivities", versionKey: false, strict: true },
);
leadActivitySchema.index({ leadId: 1, createdAt: 1 });

export const LeadActivityModel = defineModel<LeadActivity>("LeadActivity", leadActivitySchema);
