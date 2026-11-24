import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import type { DocumentTypeDefinition } from "../catalogue";

/** DOC-07: Admin changes and additions to the catalogue (_id = type key). */
export type DocumentTypeRecord = DocumentTypeDefinition & { _id: string; updatedBy: string; updatedAt: Date };

const documentTypeSchema = new Schema<DocumentTypeRecord>(
  {
    _id: { type: String, required: true },
    key: { type: String, required: true },
    title: { type: String, required: true },
    section: { type: String, required: true },
    sensitivity: { type: String, required: true, enum: ["standard", "high"] },
    rule: { type: Schema.Types.Mixed, required: true },
    allowed: { type: [String], required: true },
    maxMb: { type: Number, required: true },
    slots: { type: Number, required: true },
    needsApproval: { type: Boolean, required: true },
    active: { type: Boolean, required: true },
    updatedBy: { type: String, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "documentTypes", versionKey: false, strict: true },
);

export const DocumentTypeModel = defineModel<DocumentTypeRecord>("DocumentType", documentTypeSchema);

/** One slot of one type for one student; its files are versions (DOC-05). */
export type DocumentRecord = {
  _id: string;
  ownerId: string;
  typeKey: string;
  slot: number;
  latestVersion: number;
  review: "pending" | "approved" | "rejected" | "not_needed";
  reviewNote: string | null;
  reviewedBy: string | null;
  /** The student lets their mentors see it (DOC-03 "assigned mentor, if shared"). */
  sharedWithMentors: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const documentSchema = new Schema<DocumentRecord>(
  {
    _id: ID_FIELD,
    ownerId: { type: String, required: true },
    typeKey: { type: String, required: true },
    slot: { type: Number, required: true },
    latestVersion: { type: Number, required: true, default: 0 },
    review: { type: String, required: true, enum: ["pending", "approved", "rejected", "not_needed"] },
    reviewNote: { type: String, default: null },
    reviewedBy: { type: String, default: null },
    sharedWithMentors: { type: Boolean, required: true, default: false },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "documents", versionKey: false, strict: true },
);
documentSchema.index({ ownerId: 1, typeKey: 1, slot: 1 }, { unique: true });

export const DocumentModel = defineModel<DocumentRecord>("Document", documentSchema);

/** DOC-02 status of one uploaded file. */
export type ScanStatus = "scanning" | "clean" | "infected";

export type DocumentVersionRecord = {
  _id: string;
  documentId: string;
  ownerId: string;
  version: number;
  /** Random id in the private store; no names in storage paths (DOC-09). */
  fileId: string | null;
  size: number;
  extension: string;
  mime: string;
  originalName: string;
  scanStatus: ScanStatus;
  scanReason: string | null;
  uploadedBy: string;
  createdAt: Date;
};

const versionSchema = new Schema<DocumentVersionRecord>(
  {
    _id: ID_FIELD,
    documentId: { type: String, required: true },
    ownerId: { type: String, required: true },
    version: { type: Number, required: true },
    fileId: { type: String, default: null },
    size: { type: Number, required: true },
    extension: { type: String, required: true },
    mime: { type: String, required: true },
    originalName: { type: String, default: "" },
    scanStatus: { type: String, required: true, enum: ["scanning", "clean", "infected"] },
    scanReason: { type: String, default: null },
    uploadedBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { collection: "documentVersions", versionKey: false, strict: true },
);
versionSchema.index({ documentId: 1, version: 1 }, { unique: true });
versionSchema.index({ ownerId: 1 });

export const DocumentVersionModel = defineModel<DocumentVersionRecord>("DocumentVersion", versionSchema);

/** DOC-06: bytes stored per person, changed atomically with each upload. _id = userId. */
export type StorageUsageRecord = { _id: string; bytes: number };

const usageSchema = new Schema<StorageUsageRecord>(
  { _id: { type: String, required: true }, bytes: { type: Number, required: true, default: 0 } },
  { collection: "storageUsage", versionKey: false, strict: true },
);

export const StorageUsageModel = defineModel<StorageUsageRecord>("StorageUsage", usageSchema);
