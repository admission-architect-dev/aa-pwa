import { Schema } from "mongoose";

import { defineModel } from "@/lib/db/connect";

/** PROF-05: the person's latest data export. One per user (_id = userId), so "one per 24 hours" is atomic. */
export type DataExportRecord = {
  _id: string;
  status: "pending" | "ready" | "failed";
  requestedAt: Date;
  readyAt: Date | null;
  fileId: string | null;
  /** SHA-256 of the download token; the token itself is only in the email. */
  tokenHash: string | null;
  expiresAt: Date | null;
  /** While building: the claim runs out at this time. */
  lockedUntil: Date | null;
  attempts: number;
};

const dataExportSchema = new Schema<DataExportRecord>(
  {
    _id: { type: String, required: true },
    status: { type: String, required: true, enum: ["pending", "ready", "failed"] },
    requestedAt: { type: Date, required: true },
    readyAt: { type: Date, default: null },
    fileId: { type: String, default: null },
    tokenHash: { type: String, default: null },
    expiresAt: { type: Date, default: null },
    lockedUntil: { type: Date, default: null },
    attempts: { type: Number, required: true, default: 0 },
  },
  { collection: "dataExports", versionKey: false, strict: true },
);
dataExportSchema.index({ status: 1, requestedAt: 1 });
dataExportSchema.index({ expiresAt: 1 });

export const DataExportModel = defineModel<DataExportRecord>("DataExport", dataExportSchema);

/** AUTH-10: a deletion request, erased after the grace period. _id = userId. */
export type AccountDeletionRecord = {
  _id: string;
  requestedAt: Date;
  eraseAfter: Date;
  erasedAt: Date | null;
  lockedUntil: Date | null;
};

const accountDeletionSchema = new Schema<AccountDeletionRecord>(
  {
    _id: { type: String, required: true },
    requestedAt: { type: Date, required: true },
    eraseAfter: { type: Date, required: true },
    erasedAt: { type: Date, default: null },
    lockedUntil: { type: Date, default: null },
  },
  { collection: "accountDeletions", versionKey: false, strict: true },
);
accountDeletionSchema.index({ erasedAt: 1, eraseAfter: 1 });

export const AccountDeletionModel = defineModel<AccountDeletionRecord>("AccountDeletion", accountDeletionSchema);
