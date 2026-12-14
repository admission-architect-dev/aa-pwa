import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

/**
 * Catalogue import jobs (R140: no request carries more than 3 MB or runs long).
 * The browser uploads the file in parts ("uploading"); the preview is built a step at a
 * time ("preparing") and stored here in chunks ("ready"); "Confirm" applies the chunks
 * one request at a time ("applying" → "applied"), so 50,000+ courses never time out.
 */
export type ImportStatus = "uploading" | "preparing" | "ready" | "applying" | "applied" | "failed";
export type ImportCounts = Record<"universities" | "courses", Record<"new" | "updated" | "unchanged" | "error", number>>;

export type CatalogueImportRecord = {
  _id: string;
  fileName: string;
  /** SHA-256 of the file, declared when the upload starts and checked once every part has arrived; kept for the audit trail. */
  fileHash: string;
  /** Size in bytes, declared at the start and checked on reassembly. */
  fileSize: number;
  /** The file arrives in partsTotal parts of partBytes each (the last may be shorter). */
  partsTotal: number;
  partBytes: number;
  /** True once the parts were reassembled and matched fileSize and fileHash. */
  verified: boolean;
  /** "Today" for the row checks, fixed at upload so every preview step reads the file the same way. */
  parseDate: string;
  status: ImportStatus;
  /** Preview chunks written so far, and how many there will be (0 until the plan is first built). */
  prepareDone: number;
  prepareTotal: number;
  /** Fingerprint of the plan: a later step that plans differently (the catalogue changed meanwhile) starts the preview over. */
  planHash: string | null;
  /** Set while a preview step runs, so double-clicks don't run two at once; a lock older than a few minutes is taken over. */
  stepLockAt: Date | null;
  issueCount: number;
  /** The first new and updated rows, for the preview page. */
  sample: unknown[];
  counts: ImportCounts;
  notices: string[];
  /** Chunks to apply (universities first, then courses) and how many are done. */
  chunksTotal: number;
  chunksDone: number;
  createdBy: string;
  createdAt: Date;
  /** A preview can be confirmed until then; afterwards upload the file again. */
  expiresAt: Date;
  startedAt: Date | null;
  lastProgressAt: Date | null;
  finishedAt: Date | null;
  /** Planned writes the database refused while applying (e.g. a course edited to clash meanwhile). */
  failedWrites: number;
  /** "catalogue" while applying: the unique index lets only one import apply at a time. */
  applyLock: string | null;
};

const countsSchema = new Schema({ new: Number, updated: Number, unchanged: Number, error: Number }, { _id: false });

const importSchema = new Schema<CatalogueImportRecord>(
  {
    _id: ID_FIELD,
    fileName: { type: String, required: true },
    fileHash: { type: String, required: true },
    fileSize: { type: Number, required: true },
    partsTotal: { type: Number, required: true },
    partBytes: { type: Number, required: true },
    verified: { type: Boolean, default: false },
    parseDate: { type: String, required: true },
    status: { type: String, required: true, enum: ["uploading", "preparing", "ready", "applying", "applied", "failed"] },
    prepareDone: { type: Number, default: 0 },
    prepareTotal: { type: Number, default: 0 },
    planHash: { type: String, default: null },
    stepLockAt: { type: Date, default: null },
    issueCount: { type: Number, default: 0 },
    sample: { type: [Schema.Types.Mixed], default: [] },
    counts: { type: new Schema({ universities: countsSchema, courses: countsSchema }, { _id: false }), required: true },
    notices: { type: [String], default: [] },
    chunksTotal: { type: Number, default: 0 },
    chunksDone: { type: Number, default: 0 },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    startedAt: { type: Date, default: null },
    lastProgressAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    failedWrites: { type: Number, default: 0 },
    applyLock: { type: String, default: null },
  },
  { collection: "catalogue_imports", versionKey: false, strict: true },
);
importSchema.index({ applyLock: 1 }, { unique: true, partialFilterExpression: { applyLock: { $type: "string" } } });
importSchema.index({ createdAt: -1 });

export const CatalogueImportModel = defineModel<CatalogueImportRecord>("CatalogueImport", importSchema);

/** Planned writes ("universities", "courses") and the row report ("report"), in chunks of a few hundred. */
export type ImportChunkRecord = {
  _id: string;
  importId: string;
  seq: number;
  kind: "universities" | "courses" | "report";
  items: unknown[];
  status: "pending" | "applying" | "done";
  claimedAt: Date | null;
  /** TTL: chunks are deleted a week after the preview (the import record and audit entry stay). */
  expiresAt: Date;
};

const chunkSchema = new Schema<ImportChunkRecord>(
  {
    _id: ID_FIELD,
    importId: { type: String, required: true },
    seq: { type: Number, required: true },
    kind: { type: String, required: true, enum: ["universities", "courses", "report"] },
    items: { type: [Schema.Types.Mixed], default: [] },
    status: { type: String, required: true, enum: ["pending", "applying", "done"] },
    claimedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true },
  },
  { collection: "catalogue_import_chunks", versionKey: false, strict: true },
);
chunkSchema.index({ importId: 1, kind: 1, seq: 1 }, { unique: true });
chunkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ImportChunkModel = defineModel<ImportChunkRecord>("CatalogueImportChunk", chunkSchema);

/** One part of an uploaded file (at most 3 MB, so each request stays under the hosting body limit, R140). */
export type ImportPartRecord = {
  _id: string;
  importId: string;
  index: number;
  data: Buffer;
  /** TTL: parts are deleted a week after the upload, like the chunks. */
  expiresAt: Date;
};

const partSchema = new Schema<ImportPartRecord>(
  {
    _id: ID_FIELD,
    importId: { type: String, required: true },
    index: { type: Number, required: true },
    data: { type: Buffer, required: true },
    expiresAt: { type: Date, required: true },
  },
  { collection: "catalogue_import_parts", versionKey: false, strict: true },
);
partSchema.index({ importId: 1, index: 1 }, { unique: true });
partSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ImportPartModel = defineModel<ImportPartRecord>("CatalogueImportPart", partSchema);
