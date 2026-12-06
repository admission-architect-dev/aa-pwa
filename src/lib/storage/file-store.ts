import "server-only";

import mongoose from "mongoose";

import { getEnv } from "@/config/env";
import { newId } from "@/lib/db/base-schema";

import { deleteObject, getObject, putObject, type R2Config } from "./r2";

/**
 * Private file storage: profile photos, documents, recordings and data exports.
 * Files are never public and are served only through routes that check the owner.
 *
 * QA #29 / R110: when R2 is configured, new files go to Cloudflare R2 and a small
 * record of who owns them stays in MongoDB ("storedFiles"); otherwise they go to
 * MongoDB GridFS (bucket "files"), as before. Reads, deletes, export and erasure
 * look in both, so files stored before the switch keep working.
 */
export type StoredFileMeta = {
  /** Who the file belongs to (for ownership checks and account erasure). */
  ownerId: string;
  /** What it is, e.g. "profile-photo", "document", "data-export". */
  kind: string;
  contentType: string;
};

export type StoredFile = StoredFileMeta & { id: string; bytes: Uint8Array; size: number };

const BUCKET = "files";
const R2_RECORDS = "storedFiles";
/** Final storage keys; uploads in progress use "incoming/". */
const R2_PREFIX = "files/";

type R2Record = StoredFileMeta & { _id: string; key: string; size: number; createdAt: Date };
type Backend = { config: R2Config; fetchImpl: typeof fetch };

let testBackend: Backend | null | undefined;

/** Tests only: use R2 with a fake fetch (or null for GridFS). */
export function setFileStoreBackendForTests(backend: Backend | null | undefined): void {
  testBackend = backend;
}

/** R2 when configured, else null (GridFS). */
export function r2Backend(): Backend | null {
  if (testBackend !== undefined) return testBackend;
  const config = getEnv().r2 ?? null;
  return config ? { config, fetchImpl: fetch } : null;
}

function bucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Database not connected");
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET });
}

const r2Records = () => mongoose.connection.collection<R2Record>(R2_RECORDS);

/** Stores bytes and returns the new file's id. */
export async function putFile(bytes: Uint8Array, meta: StoredFileMeta, filename = "file"): Promise<string> {
  const id = newId();
  const r2 = r2Backend();
  if (r2) {
    const key = `${R2_PREFIX}${id}`;
    await putObject(r2.config, key, bytes, meta.contentType, r2.fetchImpl);
    await r2Records().insertOne({ _id: id, key, size: bytes.byteLength, ownerId: meta.ownerId, kind: meta.kind, contentType: meta.contentType, createdAt: new Date() });
    return id;
  }
  await new Promise<void>((resolve, reject) => {
    const upload = bucket().openUploadStreamWithId(id as never, filename, { metadata: meta });
    upload.once("error", reject);
    upload.once("finish", () => resolve());
    upload.end(Buffer.from(bytes));
  });
  return id;
}

type FileDoc = { _id: string; length: number; metadata?: Partial<StoredFileMeta> };

/** Reads a whole file, or null if it doesn't exist. Callers check `ownerId` before serving it. */
export async function readFile(id: string): Promise<StoredFile | null> {
  const record = await r2Records().findOne({ _id: id });
  if (record) {
    const r2 = r2Backend();
    if (!r2) throw new Error("This file is in R2 storage, which isn't configured");
    const bytes = await getObject(r2.config, record.key, r2.fetchImpl);
    return bytes ? { id, bytes, size: record.size, ownerId: record.ownerId, kind: record.kind, contentType: record.contentType } : null;
  }
  const doc = await mongoose.connection.collection<FileDoc>(`${BUCKET}.files`).findOne({ _id: id });
  if (!doc?.metadata?.ownerId || !doc.metadata.kind || !doc.metadata.contentType) return null;
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    const stream = bucket().openDownloadStream(id as never);
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.once("error", reject);
    stream.once("end", () => resolve());
  });
  const bytes = new Uint8Array(Buffer.concat(chunks));
  return { id, bytes, size: doc.length, ownerId: doc.metadata.ownerId, kind: doc.metadata.kind, contentType: doc.metadata.contentType };
}

export async function deleteFile(id: string): Promise<void> {
  const record = await r2Records().findOne({ _id: id });
  if (record) {
    const r2 = r2Backend();
    if (!r2) throw new Error("This file is in R2 storage, which isn't configured");
    await deleteObject(r2.config, record.key, r2.fetchImpl);
    await r2Records().deleteOne({ _id: id });
    return;
  }
  try {
    await bucket().delete(id as never);
  } catch (error) {
    // Already gone is fine.
    if (!(error instanceof Error) || !/FileNotFound|not found/i.test(error.message)) throw error;
  }
}

/** AUTH-10 erasure: every file a person owns, in either store. */
export async function deleteFilesOwnedBy(ownerId: string): Promise<number> {
  const [gridfs, r2] = await Promise.all([
    mongoose.connection.collection<FileDoc>(`${BUCKET}.files`).find({ "metadata.ownerId": ownerId }, { projection: { _id: 1 } }).toArray(),
    r2Records().find({ ownerId }, { projection: { _id: 1 } }).toArray(),
  ]);
  for (const doc of [...gridfs, ...r2]) await deleteFile(doc._id);
  return gridfs.length + r2.length;
}

/** Every file a person owns (data export), in either store. */
export async function listFilesOwnedBy(ownerId: string): Promise<{ id: string; kind: string; contentType: string }[]> {
  const [gridfs, r2] = await Promise.all([
    mongoose.connection.collection<FileDoc>(`${BUCKET}.files`).find({ "metadata.ownerId": ownerId }).toArray(),
    r2Records().find({ ownerId }).toArray(),
  ]);
  return [
    ...gridfs.map((doc) => ({ id: doc._id, kind: doc.metadata?.kind ?? "file", contentType: doc.metadata?.contentType ?? "application/octet-stream" })),
    ...r2.map((record) => ({ id: record._id, kind: record.kind, contentType: record.contentType })),
  ];
}
