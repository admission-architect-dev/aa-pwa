import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { readFile as readStoredFile, putFile } from "@/lib/storage/file-store";

import { backupDatabase, checkPassphrase, openBackup, parseArgs, restoreDatabase } from "../../scripts/db-backup.mjs";
import { startTestDb } from "../helpers/test-db";

const PASSPHRASE = "correct horse battery staple 2026";
const NOW = new Date("2026-11-29T21:00:00Z");

describe("R108 encrypted database backup", () => {
  let stop: () => Promise<void>;
  let folder: string;
  const db = () => mongoose.connection.db!;

  beforeAll(async () => {
    stop = (await startTestDb()).stop;
  }, 300_000);
  afterAll(async () => stop());
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "aa-backup-"));
    for (const collection of await db().listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await db().collection(collection.name).deleteMany({});
    }
  });

  async function seed() {
    await db().collection("people").insertMany([
      { _id: "p1" as never, name: "Ayesha", joined: new Date("2026-01-02T03:04:05.678Z"), score: 7.5, tags: ["uk"], nested: { ok: true } },
      { _id: "p2" as never, name: "Bilal", joined: new Date("2026-02-03T00:00:00Z"), score: 6, raw: new mongoose.mongo.Binary(Buffer.from([0, 1, 2, 255])) },
    ]);
    const fileId = await putFile(new Uint8Array([1, 2, 3, 4, 5]), { ownerId: "p1", kind: "document", contentType: "application/pdf" }, "cv.pdf");
    return fileId;
  }

  it("restores every document and uploaded file exactly, with types intact", async () => {
    const fileId = await seed();
    const before = await db().collection("people").find({}, { sort: { _id: 1 } }).toArray();
    const summary = await backupDatabase(db(), folder, PASSPHRASE, NOW);
    expect(summary.counts).toMatchObject({ people: 2, "files.files": 1, "files.chunks": 1 });
    expect(summary.sha256).toMatch(/^[0-9a-f]{64}$/);

    const data = await readFile(summary.file);
    // Encrypted: no plain names or JSON in the file.
    expect(data.toString("latin1")).not.toContain("Ayesha");

    await db().collection("people").deleteMany({});
    await db().collection("files.files").deleteMany({});
    await db().collection("files.chunks").deleteMany({});
    const restored = await restoreDatabase(db(), data, PASSPHRASE, { confirmDb: db().databaseName, replace: false });
    expect(restored.counts.people).toBe(2);

    const after = await db().collection("people").find({}, { sort: { _id: 1 } }).toArray();
    expect(after).toEqual(before);
    expect(after[0]?.joined).toBeInstanceOf(Date);
    const file = await readStoredFile(fileId);
    expect(Array.from(file?.bytes ?? [])).toEqual([1, 2, 3, 4, 5]);
    await rm(folder, { recursive: true, force: true });
  });

  it("can't be opened with the wrong passphrase or after any byte changes", async () => {
    await seed();
    const { file } = await backupDatabase(db(), folder, PASSPHRASE, NOW);
    const data = await readFile(file);
    expect(() => openBackup(data, "the wrong passphrase, long enough")).toThrow(/passphrase is wrong or the file has been changed/);
    const tampered = Buffer.from(data);
    tampered[tampered.length - 40]! ^= 1;
    expect(() => openBackup(tampered, PASSPHRASE)).toThrow(/passphrase is wrong or the file has been changed/);
    expect(() => openBackup(Buffer.from("not a backup at all, definitely not"), PASSPHRASE)).toThrow(/isn't an Admission Architect backup/);
    await rm(folder, { recursive: true, force: true });
  });

  it("refuses the wrong target database, and collections that already hold data unless --replace", async () => {
    await seed();
    const { file } = await backupDatabase(db(), folder, PASSPHRASE, NOW);
    const data = await readFile(file);
    await expect(restoreDatabase(db(), data, PASSPHRASE, { confirmDb: "aa_production", replace: false })).rejects.toThrow(/Pass --confirm-db aa_test/);
    await expect(restoreDatabase(db(), data, PASSPHRASE, { confirmDb: db().databaseName, replace: false })).rejects.toThrow(/already hold data/);

    await db().collection("people").updateOne({ _id: "p1" as never }, { $set: { name: "Changed" } });
    await restoreDatabase(db(), data, PASSPHRASE, { confirmDb: db().databaseName, replace: true });
    expect((await db().collection("people").findOne({ _id: "p1" as never }))?.name).toBe("Ayesha");
    expect(await db().collection("people").countDocuments()).toBe(2);
    await rm(folder, { recursive: true, force: true });
  });

  it("needs a long passphrase and clear commands", () => {
    expect(() => checkPassphrase("short")).toThrow(/at least 24/);
    expect(() => checkPassphrase(undefined)).toThrow(/at least 24/);
    expect(parseArgs(["backup", "--out", "dir"])).toEqual({ command: "backup", out: "dir" });
    expect(parseArgs(["restore", "f.aabk", "--confirm-db", "aa_dev", "--replace"])).toEqual({ command: "restore", file: "f.aabk", confirmDb: "aa_dev", replace: true });
    expect(() => parseArgs(["restore", "f.aabk"])).toThrow(/--confirm-db/);
    expect(() => parseArgs(["backup"])).toThrow(/--out/);
    expect(() => parseArgs(["delete-everything"])).toThrow(/Use:/);
  });
});
