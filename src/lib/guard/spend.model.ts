import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

/** Billable outbound services (GUARD-12/13/14). */
export const PAID_PROVIDERS = ["ai", "speech", "email"] as const;
export type PaidProvider = (typeof PAID_PROVIDERS)[number];

/** GUARD-12: one billable call. Cost in micro-USD (1,000,000 = $1). */
export type UsageRecord = {
  _id: string;
  provider: PaidProvider;
  feature: string;
  userId: string | null;
  units: number;
  unitKind: "tokens" | "seconds" | "emails";
  costMicro: number;
  ok: boolean;
  at: Date;
};

const usageSchema = new Schema<UsageRecord>(
  {
    _id: ID_FIELD,
    provider: { type: String, required: true },
    feature: { type: String, required: true },
    userId: { type: String, default: null },
    units: { type: Number, required: true },
    unitKind: { type: String, required: true },
    costMicro: { type: Number, required: true },
    ok: { type: Boolean, required: true },
    at: { type: Date, required: true },
  },
  { collection: "usageRecords", versionKey: false, strict: true },
);
usageSchema.index({ provider: 1, at: -1 });
usageSchema.index({ userId: 1, at: -1 });
// Usage detail is kept 13 months (a full year of reconciliation), then expires.
usageSchema.index({ at: 1 }, { expireAfterSeconds: 400 * 24 * 60 * 60 });

export const UsageModel = defineModel<UsageRecord>("UsageRecord", usageSchema);

/**
 * GUARD-05/13: the month's committed spend per provider (_id = "ai:2026-12").
 * Reservations add the estimate before a call; settling swaps it for the real cost.
 */
export type SpendCounterRecord = { _id: string; provider: PaidProvider; month: string; committedMicro: number; alerted: number[] };

const counterSchema = new Schema<SpendCounterRecord>(
  {
    _id: { type: String, required: true },
    provider: { type: String, required: true },
    month: { type: String, required: true },
    committedMicro: { type: Number, default: 0 },
    alerted: { type: [Number], default: [] },
  },
  { collection: "spendCounters", versionKey: false, strict: true },
);

export const SpendCounterModel = defineModel<SpendCounterRecord>("SpendCounter", counterSchema);

/** GUARD-07: calls in flight per user and provider (_id = "user:ai"). Entries older than 2 minutes are stale. */
export type InFlightRecord = { _id: string; entries: { id: string; at: Date }[] };

const inFlightSchema = new Schema<InFlightRecord>(
  { _id: { type: String, required: true }, entries: { type: [new Schema({ id: String, at: Date }, { _id: false })], default: [] } },
  { collection: "inFlightCalls", versionKey: false, strict: true },
);

export const InFlightModel = defineModel<InFlightRecord>("InFlightCall", inFlightSchema);

/** GUARD-10: one running copy of each scheduled job (_id = job name). */
export type JobLockRecord = { _id: string; holder: string; expiresAt: Date };

const jobLockSchema = new Schema<JobLockRecord>(
  { _id: { type: String, required: true }, holder: { type: String, required: true }, expiresAt: { type: Date, required: true } },
  { collection: "jobLocks", versionKey: false, strict: true },
);

export const JobLockModel = defineModel<JobLockRecord>("JobLock", jobLockSchema);
