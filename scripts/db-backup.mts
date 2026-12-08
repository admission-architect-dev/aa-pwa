/**
 * Encrypted database backups (risk R108: the free Atlas M0 tier has no backups).
 *
 *   node scripts/db-backup.mts backup --out <folder>
 *       reads BACKUP_MONGODB_URI (a read-only database user) and BACKUP_PASSPHRASE;
 *       BACKUP_MONGODB_DB names the database if the link doesn't
 *   node scripts/db-backup.mts restore <file> --confirm-db <database> [--replace]
 *       reads RESTORE_MONGODB_URI and BACKUP_PASSPHRASE; RESTORE_MONGODB_DB likewise
 *
 * A backup is every collection of the database in the URI, including uploaded
 * files (GridFS "files.files" and "files.chunks"), as Extended JSON so dates,
 * ids and binary data come back exactly. It is gzipped, then encrypted with
 * AES-256-GCM using a key derived from the passphrase (scrypt), so a copy
 * without the passphrase is unreadable and any change to it is detected.
 * Indexes aren't copied: after a restore, run the sync-indexes job.
 *
 * Restore refuses unless --confirm-db names the target database exactly, and
 * refuses to write into collections that already hold data unless --replace.
 * Neither command prints the database link or any document.
 *
 * Self-contained on purpose (plain Node runs it, without the app's "@/" paths).
 * tests/integration/db-backup.test.ts covers the round trip and the refusals.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { createGzip, gunzipSync } from "node:zlib";

import mongoose, { type mongo } from "mongoose";

const { EJSON } = mongoose.mongo.BSON;

const MAGIC = Buffer.from("AABK1\n", "latin1");
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const FORMAT_VERSION = 1;
const MIN_PASSPHRASE = 24;
const INSERT_BATCH = 500;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

export type BackupSummary = { file: string; database: string; counts: Record<string, number>; bytes: number; sha256: string };
export type RestoreSummary = { database: string; counts: Record<string, number> };

type HeaderLine = { type: "backup"; version: number; database: string; createdAt: string };
type DocLine = { c: string; d: unknown };
type EndLine = { type: "end"; counts: Record<string, number> };

function keyFor(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, 32, SCRYPT);
}

export function checkPassphrase(passphrase: string | undefined): string {
  const value = passphrase?.trim() ?? "";
  if (value.length < MIN_PASSPHRASE) throw new Error(`BACKUP_PASSPHRASE must be at least ${MIN_PASSPHRASE} characters.`);
  return value;
}

async function collectionNames(db: mongo.Db): Promise<string[]> {
  const collections = await db.listCollections({ type: "collection" }, { nameOnly: true }).toArray();
  return collections.map((collection) => collection.name).filter((name) => !name.startsWith("system.")).sort();
}

/** Lines of the backup, before compression: a header, one line per document, then the counts. */
async function* backupLines(db: mongo.Db, createdAt: Date, counts: Record<string, number>): AsyncGenerator<string> {
  const header: HeaderLine = { type: "backup", version: FORMAT_VERSION, database: db.databaseName, createdAt: createdAt.toISOString() };
  yield `${JSON.stringify(header)}\n`;
  for (const name of await collectionNames(db)) {
    counts[name] = 0;
    for await (const doc of db.collection(name).find({}, { sort: { _id: 1 } })) {
      const line: DocLine = { c: name, d: EJSON.serialize(doc, { relaxed: false }) };
      yield `${JSON.stringify(line)}\n`;
      counts[name] += 1;
    }
  }
  const end: EndLine = { type: "end", counts };
  yield `${JSON.stringify(end)}\n`;
}

/** Writes an encrypted backup of `db` into `folder` and returns what it wrote. */
export async function backupDatabase(db: mongo.Db, folder: string, passphrase: string, now: Date): Promise<BackupSummary> {
  const key = checkPassphrase(passphrase);
  await mkdir(folder, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const file = join(folder, `${db.databaseName}-${stamp}.aabk`);

  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", keyFor(key, salt), iv);
  const counts: Record<string, number> = {};

  const out = createWriteStream(file, { flags: "wx", mode: 0o600 });
  out.write(Buffer.concat([MAGIC, salt, iv]));
  await pipeline(Readable.from(backupLines(db, now, counts)), createGzip({ level: 9 }), cipher, out);
  await writeFile(file, cipher.getAuthTag(), { flag: "a" });

  const bytes = await readFile(file);
  return { file, database: db.databaseName, counts, bytes: (await stat(file)).size, sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** Decrypts and checks a backup. Throws on a wrong passphrase or any changed byte. */
export function openBackup(data: Buffer, passphrase: string): { header: HeaderLine; docs: DocLine[]; counts: Record<string, number> } {
  const key = checkPassphrase(passphrase);
  const minimum = MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES;
  if (data.length < minimum || !data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("This isn't an Admission Architect backup file.");
  let offset = MAGIC.length;
  const salt = data.subarray(offset, (offset += SALT_BYTES));
  const iv = data.subarray(offset, (offset += IV_BYTES));
  const body = data.subarray(offset, data.length - TAG_BYTES);
  const tag = data.subarray(data.length - TAG_BYTES);

  let plain: Buffer;
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyFor(key, salt), iv);
    decipher.setAuthTag(tag);
    plain = gunzipSync(Buffer.concat([decipher.update(body), decipher.final()]));
  } catch {
    throw new Error("Can't open the backup: the passphrase is wrong or the file has been changed or damaged.");
  }

  const lines = plain.toString("utf8").split("\n").filter(Boolean);
  const header = JSON.parse(lines[0] ?? "null") as HeaderLine | null;
  const end = JSON.parse(lines.at(-1) ?? "null") as EndLine | null;
  if (header?.type !== "backup" || header.version !== FORMAT_VERSION || end?.type !== "end") throw new Error("The backup is incomplete or from an unknown version.");
  const docs = lines.slice(1, -1).map((line) => JSON.parse(line) as DocLine);

  const found: Record<string, number> = {};
  for (const doc of docs) found[doc.c] = (found[doc.c] ?? 0) + 1;
  for (const [name, count] of Object.entries(end.counts)) {
    if ((found[name] ?? 0) !== count) throw new Error(`The backup is incomplete: ${name} has ${found[name] ?? 0} of ${count} documents.`);
  }
  return { header, docs, counts: end.counts };
}

/** Restores a backup into `db`. Refuses non-empty collections unless `replace`. */
export async function restoreDatabase(db: mongo.Db, data: Buffer, passphrase: string, options: { confirmDb: string; replace: boolean }): Promise<RestoreSummary> {
  if (options.confirmDb !== db.databaseName) {
    throw new Error(`Refusing to restore: the target database is "${db.databaseName}". Pass --confirm-db ${db.databaseName} to confirm.`);
  }
  const { docs, counts } = openBackup(data, passphrase);
  const names = Object.keys(counts);

  if (!options.replace) {
    const busy: string[] = [];
    for (const name of names) if ((await db.collection(name).estimatedDocumentCount()) > 0) busy.push(name);
    if (busy.length > 0) throw new Error(`Refusing to restore: ${busy.join(", ")} already hold data. Pass --replace to overwrite them.`);
  }

  for (const name of names) {
    const collection = db.collection(name);
    if (options.replace) await collection.deleteMany({});
    const batch: mongo.Document[] = [];
    for (const line of docs) {
      if (line.c !== name) continue;
      batch.push(EJSON.deserialize(line.d as mongo.Document, { relaxed: false }) as mongo.Document);
      if (batch.length === INSERT_BATCH) await collection.insertMany(batch.splice(0));
    }
    if (batch.length > 0) await collection.insertMany(batch);
  }
  return { database: db.databaseName, counts };
}

type Command = { command: "backup"; out: string } | { command: "restore"; file: string; confirmDb: string; replace: boolean };

/** Reads the command-line words after the script name. Throws a readable Error on bad input. */
export function parseArgs(args: readonly string[]): Command {
  const [command, ...rest] = args.map((arg) => arg.trim());
  if (command === "backup") {
    const at = rest.indexOf("--out");
    const out = at >= 0 ? rest[at + 1] : undefined;
    if (!out || out.startsWith("--")) throw new Error("Use: backup --out <folder>");
    return { command, out };
  }
  if (command === "restore") {
    const file = rest[0];
    const at = rest.indexOf("--confirm-db");
    const confirmDb = at >= 0 ? rest[at + 1] : undefined;
    if (!file || file.startsWith("--") || !confirmDb || confirmDb.startsWith("--")) throw new Error("Use: restore <file> --confirm-db <database> [--replace]");
    return { command, file, confirmDb, replace: rest.includes("--replace") };
  }
  throw new Error("Use: backup --out <folder>, or restore <file> --confirm-db <database> [--replace]");
}

async function withDatabase<T>(uri: string | undefined, name: string, run: (db: mongo.Db) => Promise<T>): Promise<T> {
  if (!uri) throw new Error(`${name} isn't set.`);
  const dbName = process.env[name.replace(/_URI$/, "_DB")]?.trim();
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 15_000, ...(dbName ? { dbName } : {}) }).asPromise();
  try {
    if (!connection.db) throw new Error("Not connected.");
    // MongoDB falls back to "test" when the link names no database (found in production 2026-11-29).
    if (["test", "admin", "local", "config"].includes(connection.db.databaseName)) {
      throw new Error(`Refusing to use the "${connection.db.databaseName}" database. Name the real one in the link or in ${name.replace(/_URI$/, "_DB")}.`);
    }
    return await run(connection.db);
  } finally {
    await connection.close();
  }
}

function describeCounts(counts: Record<string, number>): string {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return `${Object.keys(counts).length} collections, ${total} documents`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const passphrase = checkPassphrase(process.env.BACKUP_PASSPHRASE);
  if (options.command === "backup") {
    const result = await withDatabase(process.env.BACKUP_MONGODB_URI, "BACKUP_MONGODB_URI", (db) => backupDatabase(db, options.out, passphrase, new Date()));
    console.log(`Backed up ${result.database}: ${describeCounts(result.counts)}, ${result.bytes} bytes, sha256 ${result.sha256}.`);
    return;
  }
  const data = await readFile(options.file);
  const result = await withDatabase(process.env.RESTORE_MONGODB_URI, "RESTORE_MONGODB_URI", (db) => restoreDatabase(db, data, passphrase, options));
  console.log(`Restored ${describeCounts(result.counts)} into ${result.database}. Now run the sync-indexes job (docs/DEPLOY_CHECKLIST.md).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message.replace(/mongodb(\+srv)?:\/\/\S+/g, "[database link]") : "Something went wrong.");
    process.exitCode = 1;
  });
}
