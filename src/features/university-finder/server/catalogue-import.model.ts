import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

/**
 * Catalogue import jobs. A preview stores its plan here in chunks; "Confirm" applies the
 * chunks one request at a time, so 50,000+ courses never hit a request timeout.
 */
export type ImportStatus = "ready" | "applying" | "applied" | "failed";
export type ImportCounts = Record<"universities" | "courses", Record<"new" | "updated" | "unchanged" | "error", number>>;

export type CatalogueImportRecord = {
  _id: string;
  fileName: string;
  /** SHA-256 of the uploaded file, for the audit trail. */
  fileHash: string;
  status: ImportStatus;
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
    status: { type: String, required: true, enum: ["ready", "applying", "applied", "failed"] },
    counts: { type: new Schema({ universities: countsSchema, courses: countsSchema }, { _id: false }), required: true },
    notices: { type: [String], default: [] },
    chunksTotal: { type: Number, required: true },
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
