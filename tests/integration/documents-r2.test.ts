import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { downloadDocumentDefinition, finishDirectUploadDefinition, getDownloadLinkDefinition, startDirectUploadDefinition, uploadDocumentDefinition } from "@/features/document-vault/server/documents";
import { DocumentVersionModel } from "@/features/document-vault/server/document.model";
import { clearSettingsCache } from "@/features/settings/server/settings";
import type { SessionUser } from "@/lib/auth/session";
import { deleteFile, deleteFilesOwnedBy, listFilesOwnedBy, putFile, readFile, setFileStoreBackendForTests } from "@/lib/storage/file-store";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-06T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];

/** An in-memory stand-in for R2: keyed by bucket path, checks the request is signed. */
const objects = new Map<string, Uint8Array>();
const fakeR2: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.host !== "0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com" || !url.searchParams.get("X-Amz-Signature")) return new Response(null, { status: 403 });
  const path = decodeURIComponent(url.pathname);
  const method = init?.method ?? "GET";
  if (method === "PUT") {
    objects.set(path, new Uint8Array(Buffer.from(init?.body as Buffer)));
    return new Response(null, { status: 200 });
  }
  if (method === "DELETE") {
    objects.delete(path);
    return new Response(null, { status: 204 });
  }
  const bytes = objects.get(path);
  return bytes ? new Response(Buffer.from(bytes)) : new Response(null, { status: 404 });
};
const config = { accountId: "0123456789abcdef0123456789abcdef", accessKeyId: "AKID", secretAccessKey: "test-secret", bucket: "aa-files" };

const pdf = (size: number) => {
  const head = Buffer.from("%PDF-1.7\n", "latin1");
  const tail = Buffer.from("\n%%EOF", "latin1");
  return new Uint8Array(Buffer.concat([head, Buffer.alloc(size - head.length - tail.length, 0x20), tail]));
};

/** What the browser does with the link: PUT the bytes straight to R2. */
async function browserPut(url: string, bytes: Uint8Array) {
  await fakeR2(url, { method: "PUT", body: Buffer.from(bytes) });
}

async function directUpload(user: SessionUser, bytes: Uint8Array, type = "passport") {
  const { uploadId, url } = expectOk(await runAs(startDirectUploadDefinition, { type, slot: 1, name: "scan.pdf", size: bytes.byteLength }, user, deps));
  await browserPut(url, bytes);
  return runAs(finishDirectUploadDefinition, { uploadId }, user, deps);
}

describe("QA #29 / R110: files in R2, direct uploads past Vercel's 4.5 MB limit", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    objects.clear();
    setFileStoreBackendForTests({ config, fetchImpl: fakeR2 });
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });
  afterEach(() => setFileStoreBackendForTests(undefined));

  it("a 7 MB PDF goes straight to R2, passes the normal checks, and downloads", async () => {
    const student = await makeUser("student");
    const big = pdf(7 * 1024 * 1024);
    const { documentId, version } = expectOk(await directUpload(student, big));
    expect(version).toBe(1);
    // Only the checked copy is kept; the incoming object is deleted.
    expect([...objects.keys()].filter((key) => key.includes("/incoming/"))).toEqual([]);
    expect([...objects.keys()].filter((key) => key.includes("/files/"))).toHaveLength(1);

    const stored = await DocumentVersionModel.findOne({ documentId }).lean();
    const link = expectOk(await runAs(getDownloadLinkDefinition, { versionId: stored!._id }, student, deps));
    const query = new URL(link.url, "http://x").searchParams;
    const file = expectOk(await runAs(downloadDocumentDefinition, { v: query.get("v"), e: query.get("e"), s: query.get("s") }, student, deps));
    expect(file.bytes.byteLength).toBe(big.byteLength);
  });

  it("refuses before any bytes move: over the type's limit, unknown slot, teen awaiting consent", async () => {
    const student = await makeUser("student");
    expect(await runAs(startDirectUploadDefinition, { type: "passport", slot: 1, size: 26 * 1024 * 1024 }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(startDirectUploadDefinition, { type: "passport", slot: 9, size: 1000 }, student, deps)).toMatchObject({ ok: false });
    const teen = await makeUser("student", { status: "pending_guardian_consent", dateOfBirth: "2011-03-03" });
    expect(await runAs(startDirectUploadDefinition, { type: "passport", slot: 1, size: 1000 }, teen, deps)).toMatchObject({ ok: false, status: 403, code: "CONSENT_REQUIRED" });
  });

  it("an upload can be finished once, only by its owner, only with the declared size", async () => {
    const student = await makeUser("student");
    const other = await makeUser("student");
    const bytes = pdf(5 * 1024 * 1024);
    const { uploadId, url } = expectOk(await runAs(startDirectUploadDefinition, { type: "passport", slot: 1, name: "scan.pdf", size: bytes.byteLength }, student, deps));
    await browserPut(url, bytes);
    expect(await runAs(finishDirectUploadDefinition, { uploadId }, other, deps)).toMatchObject({ ok: false, status: 404 });
    expectOk(await runAs(finishDirectUploadDefinition, { uploadId }, student, deps));
    expect(await runAs(finishDirectUploadDefinition, { uploadId }, student, deps)).toMatchObject({ ok: false, status: 404 });

    // A different body than the one declared is refused and not kept.
    const second = expectOk(await runAs(startDirectUploadDefinition, { type: "passport", slot: 1, size: 1_000_000 }, student, deps));
    await browserPut(second.url, pdf(900_000));
    expect(await runAs(finishDirectUploadDefinition, { uploadId: second.uploadId }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect([...objects.keys()].filter((key) => key.includes("/incoming/"))).toEqual([]);

    // A link left unused past its time is refused.
    const third = expectOk(await runAs(startDirectUploadDefinition, { type: "passport", slot: 1, size: 1000 }, student, deps));
    await browserPut(third.url, pdf(1000));
    time.set("2026-12-06T10:00:00Z");
    expect(await runAs(finishDirectUploadDefinition, { uploadId: third.uploadId }, student, deps)).toMatchObject({ ok: false, status: 409 });
  });

  it("without R2, direct uploads are refused and the normal route still works", async () => {
    setFileStoreBackendForTests(null);
    const student = await makeUser("student");
    expect(await runAs(startDirectUploadDefinition, { type: "passport", slot: 1, size: 1000 }, student, deps)).toMatchObject({ ok: false, status: 409 });
    expectOk(await runAs(uploadDocumentDefinition, { type: "passport", slot: 1, name: "a.pdf", body: pdf(2000) }, student, deps));
  });

  it("files stored in the database before the switch stay readable, listable and erasable", async () => {
    setFileStoreBackendForTests(null);
    const old = await putFile(new Uint8Array([1, 2, 3]), { ownerId: "u1", kind: "document", contentType: "application/pdf" });
    setFileStoreBackendForTests({ config, fetchImpl: fakeR2 });
    const fresh = await putFile(new Uint8Array([4, 5]), { ownerId: "u1", kind: "profile-photo", contentType: "image/jpeg" });
    expect(Array.from((await readFile(old))!.bytes)).toEqual([1, 2, 3]);
    expect(Array.from((await readFile(fresh))!.bytes)).toEqual([4, 5]);
    expect((await listFilesOwnedBy("u1")).map((file) => file.kind).sort()).toEqual(["document", "profile-photo"]);
    expect(await deleteFilesOwnedBy("u1")).toBe(2);
    expect(await readFile(old)).toBeNull();
    expect(await readFile(fresh)).toBeNull();
    expect(objects.size).toBe(0);
    await deleteFile(fresh);
  });
});
