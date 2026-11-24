import "server-only";

import mongoose from "mongoose";

import { newId } from "@/lib/db/base-schema";

/**
 * Private file storage in MongoDB GridFS (bucket "files"): profile photos,
 * documents, recordings and data exports. No separate storage account is
 * needed; files are never public and are served only through routes that
 * check the owner. Swap for object storage behind this interface if volume grows.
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

function bucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Database not connected");
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET });
}

/** Stores bytes and returns the new file's id. */
export async function putFile(bytes: Uint8Array, meta: StoredFileMeta, filename = "file"): Promise<string> {
  const id = newId();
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
  try {
    await bucket().delete(id as never);
  } catch (error) {
    // Already gone is fine.
    if (!(error instanceof Error) || !/FileNotFound|not found/i.test(error.message)) throw error;
  }
}

/** AUTH-10 erasure: every file a person owns. */
export async function deleteFilesOwnedBy(ownerId: string): Promise<number> {
  const docs = await mongoose.connection.collection<FileDoc>(`${BUCKET}.files`).find({ "metadata.ownerId": ownerId }, { projection: { _id: 1 } }).toArray();
  for (const doc of docs) await deleteFile(doc._id);
  return docs.length;
}

/** Every file a person owns (data export). */
export async function listFilesOwnedBy(ownerId: string): Promise<{ id: string; kind: string; contentType: string }[]> {
  const docs = await mongoose.connection.collection<FileDoc>(`${BUCKET}.files`).find({ "metadata.ownerId": ownerId }).toArray();
  return docs.map((doc) => ({ id: doc._id, kind: doc.metadata?.kind ?? "file", contentType: doc.metadata?.contentType ?? "application/octet-stream" }));
}
