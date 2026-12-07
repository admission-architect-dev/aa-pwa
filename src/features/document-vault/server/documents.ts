import "server-only";

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import type { BookingStatus } from "@/features/bookings/constants/booking.constants";
import { BookingModel } from "@/features/bookings/server/booking.model";
import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { ProfileModel } from "@/features/profiles/server/profile.model";
import { getSetting } from "@/features/settings/server/settings";
import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { appSecretFor } from "@/lib/auth/auth";
import { assertGuardianConsent } from "@/lib/auth/guardian-consent";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { DOCUMENT_FILE_TYPES, detectDocumentType, documentFileName, scanDocument } from "@/lib/files/documents";
import { createZip, type ZipEntry } from "@/lib/files/zip";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";
import { deleteFile, putFile, r2Backend, readFile } from "@/lib/storage/file-store";
import { deleteObject, getObject, presignUpload } from "@/lib/storage/r2";
import { HOUR_MS, MINUTE_MS } from "@/lib/time/clock";

import { appliesTo, DEFAULT_DOCUMENT_TYPES, DOCUMENT_SECTIONS, type DocumentTypeDefinition } from "../catalogue";
import { DocumentModel, type DocumentRecord, DocumentTypeModel, DocumentVersionModel, type DocumentVersionRecord, StorageUsageModel } from "./document.model";

/** DOC-01: largest upload any type allows (internship deliverables). */
export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
const MAX_VERSIONS = 10;
const LINK_MINUTES = 5;
const ADMIN_ROLES: Role[] = ["admin", "super_admin"];
const ASSIGNED_STATUSES: BookingStatus[] = ["confirmed", "completed", "no_show"];

// ─── Catalogue (DOC-07) ────────────────────────────────────────────────────

/** Defaults merged with Admin changes and additions. */
export async function documentTypes(): Promise<DocumentTypeDefinition[]> {
  const stored = await DocumentTypeModel.find({}).lean();
  const byKey = new Map<string, DocumentTypeDefinition>(DEFAULT_DOCUMENT_TYPES.map((definition) => [definition.key, definition]));
  for (const record of stored) {
    byKey.set(record.key, { key: record.key, title: record.title, section: record.section, sensitivity: record.sensitivity, rule: record.rule, allowed: record.allowed, maxMb: record.maxMb, slots: record.slots, needsApproval: record.needsApproval, active: record.active });
  }
  return [...byKey.values()].sort((a, b) => DOCUMENT_SECTIONS.indexOf(a.section) - DOCUMENT_SECTIONS.indexOf(b.section));
}

async function typeFor(key: string): Promise<DocumentTypeDefinition> {
  const definition = (await documentTypes()).find((candidate) => candidate.key === key && candidate.active);
  if (!definition) throw new AppError("NOT_FOUND", "Unknown document type.");
  return definition;
}

const typeSchema = z.object({
  key: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/),
  title: z.string().trim().min(2).max(80),
  section: z.enum(DOCUMENT_SECTIONS),
  sensitivity: z.enum(["standard", "high"]),
  need: z.enum(["required", "optional"]),
  destinations: z.array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/)).max(20),
  levels: z.array(z.enum(["bachelors", "masters", "phd"])).max(3),
  stage: z.string().trim().max(120),
  allowed: z.array(z.enum(["pdf", "docx", "jpg", "png", "heic"])).min(1),
  maxMb: z.coerce.number().int().min(1).max(25),
  slots: z.coerce.number().int().min(1).max(20),
  needsApproval: z.boolean(),
  active: z.boolean(),
});

/** DOC-07: Admins add or change document types without a code release. */
export const saveDocumentTypeDefinition = {
  name: "documents.save-type",
  access: { kind: "permission", permission: "document:manage" },
  input: typeSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const { need, destinations, levels, stage, ...rest } = input;
    const definition: DocumentTypeDefinition = { ...rest, rule: { need, destinations, levels, stage } };
    await DocumentTypeModel.updateOne({ _id: input.key }, { $set: { ...definition, updatedBy: user.id, updatedAt: ctx.deps.clock.now() } }, { upsert: true });
    await recordAudit({ actor: actorOf(user), action: "documents.type_saved", targetType: "documentType", targetId: input.key, meta: ctx.meta, after: definition });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof typeSchema, { ok: true }>;

// ─── Access (DOC-03, DOC-08) ───────────────────────────────────────────────

/** A mentor counts as assigned when they've had a confirmed session with the student. */
export async function isAssignedMentor(mentorId: string, studentId: string): Promise<boolean> {
  return Boolean(await BookingModel.exists({ mentorId, studentId, status: op({ $in: ASSIGNED_STATUSES }) }));
}

/**
 * Who may see a document: the owner, Admins, and an assigned mentor when the
 * student shared it. High-sensitivity types follow the same rule; anyone else
 * gets a 404 (not 403), so they can't tell the file exists.
 */
async function canView(user: SessionUser, document: DocumentRecord): Promise<boolean> {
  if (document.ownerId === user.id) return true;
  if (user.permissions.has("document:manage")) return true;
  if (user.role === "mentor" && document.sharedWithMentors) return isAssignedMentor(user.id, document.ownerId);
  return false;
}

// ─── Checklist ─────────────────────────────────────────────────────────────

export type ChecklistItem = {
  key: string;
  title: string;
  section: string;
  sensitivity: "standard" | "high";
  need: "required" | "optional";
  stage: string;
  allowed: string[];
  maxMb: number;
  slots: { slot: number; documentId: string | null; review: DocumentRecord["review"] | null; shared: boolean; versions: { id: string; version: number; scanStatus: string; size: number; name: string; createdAt: string }[] }[];
};

export async function getChecklist(studentId: string): Promise<{ items: ChecklistItem[]; usedBytes: number; quotaBytes: number }> {
  const [profile, student, types, documents, versions, usage, quotaMb] = await Promise.all([
    ProfileModel.findById(studentId, { academic: 1 }).lean(),
    UserModel.findById(studentId, { name: 1 }).lean(),
    documentTypes(),
    DocumentModel.find({ ownerId: studentId }).lean(),
    DocumentVersionModel.find({ ownerId: studentId }).sort({ version: -1 }).lean(),
    StorageUsageModel.findById(studentId).lean(),
    getSetting("documents.quotaMb"),
  ]);
  const targets = { destinations: profile?.academic.targetCountries ?? [], level: profile?.academic.targetLevel ?? null };
  const items = types
    .filter((definition) => appliesTo(definition, targets) || documents.some((document) => document.typeKey === definition.key))
    .map((definition) => ({
      key: definition.key,
      title: definition.title,
      section: definition.section,
      sensitivity: definition.sensitivity,
      need: definition.rule.need,
      stage: definition.rule.stage,
      allowed: definition.allowed.map((extension) => DOCUMENT_FILE_TYPES[extension].label),
      maxMb: definition.maxMb,
      slots: Array.from({ length: definition.slots }, (_, index) => {
        const document = documents.find((candidate) => candidate.typeKey === definition.key && candidate.slot === index + 1);
        return {
          slot: index + 1,
          documentId: document?._id ?? null,
          review: document?.review ?? null,
          shared: document?.sharedWithMentors ?? false,
          versions: versions
            .filter((version) => version.documentId === document?._id)
            .map((version) => ({
              id: version._id,
              version: version.version,
              scanStatus: version.scanStatus,
              size: version.size,
              name: documentFileName({ typeTitle: definition.title, index: definition.slots > 1 ? index + 1 : null, studentName: student?.name ?? "", version: version.version, extension: version.extension }),
              createdAt: version.createdAt.toISOString(),
            })),
        };
      }),
    }));
  return { items, usedBytes: usage?.bytes ?? 0, quotaBytes: quotaMb * 1024 * 1024 };
}

// ─── Upload (DOC-01, DOC-02, DOC-05, DOC-06) ───────────────────────────────

const uploadSchema = z.object({
  type: z.string().trim().max(40),
  slot: z.coerce.number().int().min(1).max(20),
  name: z.string().trim().max(200).optional(),
  body: z.instanceof(Uint8Array),
});

async function reserveQuota(ownerId: string, bytes: number, quotaBytes: number): Promise<void> {
  await StorageUsageModel.updateOne({ _id: ownerId }, { $setOnInsert: { bytes: 0 } }, { upsert: true });
  const reserved = await StorageUsageModel.updateOne({ _id: ownerId, bytes: op({ $lte: quotaBytes - bytes }) }, { $inc: { bytes } });
  if (reserved.modifiedCount === 0) throw new AppError("QUOTA_EXCEEDED", "You've used all your document storage. Remove old files to upload more.");
}

async function releaseQuota(ownerId: string, bytes: number): Promise<void> {
  await StorageUsageModel.updateOne({ _id: ownerId }, { $inc: { bytes: -bytes } });
}

async function alertAdminsInfected(ownerId: string, reason: string, deps: Pick<ServerDeps, "env" | "clock" | "email">): Promise<void> {
  const admins = await UserModel.find({ role: op({ $in: ADMIN_ROLES }), status: "active" }, { _id: 1 }).lean();
  const ids: string[] = [];
  for (const admin of admins) ids.push(...(await notify(admin._id, "account.notice", { title: "Blocked file upload", message: `A file was blocked by the virus check (${reason}) for user ${ownerId.slice(0, 8)}. It was not stored.` }, deps)).deliveryIds);
  await sendQueuedEmails(ids, deps);
}

/**
 * POST /api/v1/documents?type=…&slot=…&name=… with the file as the body.
 * Type from content, size per type, quota reserved atomically, virus check
 * before storing; infected files are never stored (quarantined) and Admins
 * are told. Re-uploading makes the next version; at most 10 are kept.
 */
export const uploadDocumentDefinition = {
  name: "documents.upload",
  access: { kind: "authenticated" },
  input: uploadSchema,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    return storeDocument(user, input, ctx);
  },
} satisfies GuardDefinition<typeof uploadSchema, { documentId: string; version: number }>;

/**
 * DOC-01/02/05: the checks and storage every document upload goes through, whether the
 * bytes came in the request (small files) or from R2 after a direct upload (QA #29).
 */
async function storeDocument(user: SessionUser, input: { type: string; slot: number; name?: string; body: Uint8Array }, ctx: GuardContext): Promise<{ documentId: string; version: number }> {
    // QA #38: the vault is the student's; parents sign forms instead.
    if (user.role !== "student") throw new AppError("FORBIDDEN", "Only students upload to their vault.");
    await assertGuardianConsent(user, ctx.deps);
    const definition = await typeFor(input.type);
    if (input.slot > definition.slots) throw new AppError("VALIDATION_FAILED", "There's no such slot for this document.");
    if (input.body.length > definition.maxMb * 1024 * 1024) throw new AppError("FILE_TOO_LARGE", `${definition.title} files can be up to ${definition.maxMb} MB.`);
    const detected = detectDocumentType(input.body);
    // DOC-02: the virus check runs on every upload first, whatever the file claims to be.
    const scan = scanDocument(input.body, detected);
    if (scan.clean && (!detected || !definition.allowed.includes(detected))) {
      throw new AppError("VALIDATION_FAILED", `Use ${definition.allowed.map((extension) => DOCUMENT_FILE_TYPES[extension].label).join(", ")} for ${definition.title}.`);
    }

    const now = ctx.deps.clock.now();
    if (!scan.clean) {
      const reason = scan.reason ?? "unknown";
      // Sent now, not after the response: this request ends with an error, and the alert must not be lost.
      await alertAdminsInfected(user.id, reason, ctx.deps);
      await recordAudit({ actor: actorOf(user), action: "documents.infected", targetType: "user", targetId: user.id, meta: ctx.meta, after: { typeKey: definition.key, reason } });
    }

    const document = await DocumentModel.findOneAndUpdate(
      { ownerId: user.id, typeKey: definition.key, slot: input.slot },
      { $setOnInsert: { latestVersion: 0, review: definition.needsApproval ? "pending" : "not_needed", reviewNote: null, reviewedBy: null, sharedWithMentors: false, createdAt: now, updatedAt: now } },
      { upsert: true, returnDocument: "after" },
    ).lean<DocumentRecord>();
    if (!document) throw new Error("Document not created");

    let fileId: string | null = null;
    if (scan.clean) {
      await reserveQuota(user.id, input.body.length, (await getSetting("documents.quotaMb")) * 1024 * 1024);
      try {
        fileId = await putFile(input.body, { ownerId: user.id, kind: "document", contentType: DOCUMENT_FILE_TYPES[detected ?? "pdf"].mime }, "document");
      } catch (error) {
        await releaseQuota(user.id, input.body.length);
        throw error;
      }
    }
    const claimed = await DocumentModel.findOneAndUpdate(
      { _id: document._id },
      { $inc: { latestVersion: 1 }, $set: { updatedAt: now, ...(scan.clean ? { review: definition.needsApproval ? "pending" : "not_needed", reviewNote: null, reviewedBy: null } : {}) } },
      { returnDocument: "after" },
    ).lean<DocumentRecord>();
    const version = claimed?.latestVersion ?? 1;
    await DocumentVersionModel.create([
      {
        documentId: document._id,
        ownerId: user.id,
        version,
        fileId,
        size: scan.clean ? input.body.length : 0,
        extension: detected ?? "bin",
        mime: detected ? DOCUMENT_FILE_TYPES[detected].mime : "application/octet-stream",
        originalName: (input.name ?? "").replace(/[^\p{L}\p{N} ._-]+/gu, "").slice(0, 200),
        scanStatus: scan.clean ? "clean" : "infected",
        scanReason: scan.reason,
        uploadedBy: user.id,
        createdAt: now,
      },
    ]);
    // DOC-05: keep the newest 10 versions.
    const old = await DocumentVersionModel.find({ documentId: document._id }).sort({ version: -1 }).skip(MAX_VERSIONS).lean();
    for (const stale of old) {
      if (stale.fileId) await deleteFile(stale.fileId);
      if (stale.size > 0) await releaseQuota(user.id, stale.size);
      await DocumentVersionModel.deleteOne({ _id: stale._id });
    }
    if (!scan.clean) throw new AppError("VALIDATION_FAILED", "This file was blocked by our virus check and wasn't saved. Try a clean copy.");
    await recordAudit({ actor: actorOf(user), action: "documents.uploaded", targetType: "document", targetId: document._id, meta: ctx.meta, after: { typeKey: definition.key, version } });
    return { documentId: document._id, version };
}

// ─── Direct uploads to R2 (QA #29, R110) ──────────────────────────────────

/**
 * Vercel refuses request bodies over about 4.5 MB, so with R2 configured the browser
 * sends the file straight to R2: start checks everything that can be checked before
 * the bytes exist and returns a 10-minute link bound to one key and the exact size;
 * finish reads the bytes back and runs the same checks as a normal upload.
 */
type PendingUpload = { _id: string; ownerId: string; type: string; slot: number; name: string; size: number; key: string; expiresAt: Date; createdAt: Date };
const pendingUploads = () => DocumentModel.db.collection<PendingUpload>("pendingUploads");
const UPLOAD_LINK_SECONDS = 600;

const startUploadSchema = z.object({
  type: z.string().trim().max(40),
  slot: z.coerce.number().int().min(1).max(20),
  name: z.string().trim().max(200).default(""),
  size: z.coerce.number().int().min(1).max(25 * 1024 * 1024),
});

export const startDirectUploadDefinition = {
  name: "documents.upload-start",
  access: { kind: "authenticated" },
  input: startUploadSchema,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (user.role !== "student") throw new AppError("FORBIDDEN", "Only students upload to their vault.");
    await assertGuardianConsent(user, ctx.deps);
    const r2 = r2Backend();
    if (!r2) throw new AppError("INVALID_STATE", "Direct uploads aren't available. Try a file under 4 MB.");
    const definition = await typeFor(input.type);
    if (input.slot > definition.slots) throw new AppError("VALIDATION_FAILED", "There's no such slot for this document.");
    if (input.size > definition.maxMb * 1024 * 1024) throw new AppError("FILE_TOO_LARGE", `${definition.title} files can be up to ${definition.maxMb} MB.`);
    const now = ctx.deps.clock.now();
    const id = randomUUID();
    const key = `incoming/${id}`;
    await pendingUploads().insertOne({ _id: id, ownerId: user.id, type: definition.key, slot: input.slot, name: input.name, size: input.size, key, expiresAt: new Date(now.getTime() + UPLOAD_LINK_SECONDS * 1000 + 5 * MINUTE_MS), createdAt: now });
    return { uploadId: id, url: presignUpload(r2.config, key, input.size, UPLOAD_LINK_SECONDS) };
  },
} satisfies GuardDefinition<typeof startUploadSchema, { uploadId: string; url: string }>;

const finishUploadSchema = z.object({ uploadId: z.uuid() });

export const finishDirectUploadDefinition = {
  name: "documents.upload-finish",
  access: { kind: "authenticated" },
  input: finishUploadSchema,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const r2 = r2Backend();
    if (!r2) throw new AppError("INVALID_STATE", "Direct uploads aren't available.");
    // One use only, and only by the person who started it (404 for anyone else).
    const pending = await pendingUploads().findOneAndDelete({ _id: input.uploadId, ownerId: user.id });
    if (!pending) throw new AppError("NOT_FOUND", "That upload wasn't found. Please try again.");
    try {
      if (pending.expiresAt.getTime() < ctx.deps.clock.now().getTime()) throw new AppError("INVALID_STATE", "That upload took too long. Please try again.");
      const bytes = await getObject(r2.config, pending.key, r2.fetchImpl);
      if (!bytes) throw new AppError("INVALID_STATE", "The file didn't arrive. Check your connection and try again.");
      if (bytes.byteLength !== pending.size) throw new AppError("VALIDATION_FAILED", "The file changed during upload. Please try again.");
      return await storeDocument(user, { type: pending.type, slot: pending.slot, name: pending.name, body: bytes }, ctx);
    } finally {
      // The checked copy is stored separately; the incoming object is never served.
      await deleteObject(r2.config, pending.key, r2.fetchImpl).catch(() => undefined);
    }
  },
} satisfies GuardDefinition<typeof finishUploadSchema, { documentId: string; version: number }>;

/** Whether the documents page can offer direct uploads (no secrets, just a yes or no). */
export function directUploadsEnabled(): boolean {
  return r2Backend() !== null;
}

// ─── Owner actions ─────────────────────────────────────────────────────────

const shareSchema = z.object({ documentId: z.uuid(), shared: z.boolean() });

export const shareDocumentDefinition = {
  name: "documents.share",
  access: { kind: "authenticated" },
  input: shareSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const result = await DocumentModel.updateOne({ _id: input.documentId, ownerId: user.id }, { $set: { sharedWithMentors: input.shared, updatedAt: ctx.deps.clock.now() } });
    if (result.matchedCount === 0) throw new AppError("NOT_FOUND", "Document not found.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof shareSchema, { ok: true }>;

const documentIdSchema = z.object({ documentId: z.uuid() });

/** The owner removes a document and all its versions, freeing their storage. */
export const deleteDocumentDefinition = {
  name: "documents.delete",
  access: { kind: "authenticated" },
  input: documentIdSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const document = await DocumentModel.findOne({ _id: input.documentId, ownerId: user.id }).lean();
    if (!document) throw new AppError("NOT_FOUND", "Document not found.");
    const versions = await DocumentVersionModel.find({ documentId: document._id }).lean();
    for (const version of versions) {
      if (version.fileId) await deleteFile(version.fileId);
      if (version.size > 0) await releaseQuota(user.id, version.size);
    }
    await DocumentVersionModel.deleteMany({ documentId: document._id });
    await DocumentModel.deleteOne({ _id: document._id });
    await recordAudit({ actor: actorOf(user), action: "documents.deleted", targetType: "document", targetId: document._id, meta: ctx.meta, after: { typeKey: document.typeKey } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof documentIdSchema, { ok: true }>;

// ─── Review ────────────────────────────────────────────────────────────────

const reviewSchema = z.object({ documentId: z.uuid(), decision: z.enum(["approved", "rejected"]), note: z.string().trim().max(500) });

/** A counsellor (assigned mentor) or Admin approves or rejects a document. */
export const reviewDocumentDefinition = {
  name: "documents.review",
  access: { kind: "authenticated" },
  input: reviewSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const document = await DocumentModel.findById(input.documentId).lean();
    if (!document || document.ownerId === user.id || !(await canView(user, document))) throw new AppError("NOT_FOUND", "Document not found.");
    const latest = await DocumentVersionModel.findOne({ documentId: document._id }).sort({ version: -1 }).lean();
    if (latest?.scanStatus !== "clean") throw new AppError("INVALID_STATE", "There's no clean file to review.");
    await DocumentModel.updateOne({ _id: document._id }, { $set: { review: input.decision, reviewNote: input.note || null, reviewedBy: user.id, updatedAt: ctx.deps.clock.now() } });
    await recordAudit({ actor: actorOf(user), action: "documents.reviewed", targetType: "document", targetId: document._id, meta: ctx.meta, after: { decision: input.decision } });
    const definition = await typeFor(document.typeKey).catch(() => null);
    const deps = ctx.deps;
    ctx.defer(async () => {
      const result = await notify(document.ownerId, "document.reviewed", { documentType: definition?.title ?? "document", status: input.decision }, deps);
      await sendQueuedEmails(result.deliveryIds, deps);
    });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof reviewSchema, { ok: true }>;

// ─── Downloads (DOC-03) ────────────────────────────────────────────────────

function signLink(versionId: string, userId: string, expires: number, secret: string): string {
  return createHmac("sha256", secret).update(`doc-link:${versionId}:${userId}:${expires}`).digest("base64url");
}

const linkSchema = z.object({ versionId: z.uuid() });

/** Issues a 5-minute download link after the permission check. The link only works for the same person. */
export const getDownloadLinkDefinition = {
  name: "documents.link",
  access: { kind: "authenticated" },
  input: linkSchema,
  rateLimit: { limit: 300, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const version = await DocumentVersionModel.findById(input.versionId).lean();
    const document = version ? await DocumentModel.findById(version.documentId).lean() : null;
    if (!version || !document || !(await canView(user, document))) throw new AppError("NOT_FOUND", "Document not found.");
    if (version.scanStatus !== "clean") throw new AppError("FORBIDDEN", "This file failed the virus check and can't be downloaded.");
    const expires = ctx.deps.clock.now().getTime() + LINK_MINUTES * MINUTE_MS;
    return { url: `/api/v1/documents/download?v=${version._id}&e=${expires}&s=${signLink(version._id, user.id, expires, appSecretFor(ctx.deps.env))}` };
  },
} satisfies GuardDefinition<typeof linkSchema, { url: string }>;

const downloadSchema = z.object({ v: z.uuid(), e: z.coerce.number().int(), s: z.string().max(100) });

export type DocumentFile = { bytes: Uint8Array; name: string; mime: string };

async function nameFor(document: DocumentRecord, version: DocumentVersionRecord): Promise<string> {
  const [definition, owner] = await Promise.all([documentTypes().then((types) => types.find((candidate) => candidate.key === document.typeKey)), UserModel.findById(document.ownerId, { name: 1 }).lean()]);
  return documentFileName({ typeTitle: definition?.title ?? "Document", index: (definition?.slots ?? 1) > 1 ? document.slot : null, studentName: owner?.name ?? "", version: version.version, extension: version.extension });
}

/** GET /api/v1/documents/download: checks the signature, expiry, person and permission again; logs every download. */
export const downloadDocumentDefinition = {
  name: "documents.download",
  access: { kind: "authenticated" },
  input: downloadSchema,
  handler: async (input, ctx): Promise<DocumentFile> => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const expected = Buffer.from(signLink(input.v, user.id, input.e, appSecretFor(ctx.deps.env)));
    const given = Buffer.from(input.s);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw new AppError("FORBIDDEN", "This download link isn't valid.");
    if (ctx.deps.clock.now().getTime() > input.e) throw new AppError("FORBIDDEN", "This download link has expired. Open the document again.");
    const version = await DocumentVersionModel.findById(input.v).lean();
    const document = version ? await DocumentModel.findById(version.documentId).lean() : null;
    if (!version || !document || !(await canView(user, document))) throw new AppError("NOT_FOUND", "Document not found.");
    if (version.scanStatus !== "clean" || !version.fileId) throw new AppError("FORBIDDEN", "This file can't be downloaded.");
    const file = await readFile(version.fileId);
    if (!file || file.ownerId !== document.ownerId) throw new AppError("NOT_FOUND", "Document not found.");
    await recordAudit({ actor: actorOf(user), action: "documents.downloaded", targetType: "document", targetId: document._id, meta: ctx.meta, after: { version: version.version, typeKey: document.typeKey } });
    return { bytes: file.bytes, name: await nameFor(document, version), mime: version.mime };
  },
} satisfies GuardDefinition<typeof downloadSchema, DocumentFile>;

const zipSchema = z.object({ studentId: z.string().trim().min(1).max(64) });

/** DOC-09: a counsellor or Admin downloads a student's approved documents as one ZIP, named per type. */
export const approvedZipDefinition = {
  name: "documents.zip",
  access: { kind: "authenticated" },
  input: zipSchema,
  rateLimit: { limit: 30, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const documents = await DocumentModel.find({ ownerId: input.studentId, review: "approved" }).lean();
    const entries: ZipEntry[] = [];
    for (const document of documents) {
      if (!(await canView(user, document)) || document.ownerId === user.id) continue;
      const version = await DocumentVersionModel.findOne({ documentId: document._id, scanStatus: "clean" }).sort({ version: -1 }).lean();
      const file = version?.fileId ? await readFile(version.fileId) : null;
      if (!version || !file) continue;
      const name = (await nameFor(document, version)).replace(/[^\w.-]+/g, "_");
      entries.push({ name, data: file.bytes });
    }
    if (entries.length === 0) throw new AppError("NOT_FOUND", "There are no approved documents you can download for this student.");
    await recordAudit({ actor: actorOf(user), action: "documents.zip_downloaded", targetType: "user", targetId: input.studentId, meta: ctx.meta, after: { files: entries.length } });
    return { bytes: createZip(entries, ctx.deps.clock.now()) };
  },
} satisfies GuardDefinition<typeof zipSchema, { bytes: Uint8Array }>;

/** Documents of one student that a counsellor or Admin can see (shared or all for Admins). */
export async function getStudentDocumentsForStaff(user: SessionUser, studentId: string): Promise<{ name: string; items: { documentId: string; title: string; slot: number; review: string; sensitivity: string; versions: { id: string; version: number; scanStatus: string }[] }[] } | null> {
  const student = await UserModel.findById(studentId, { name: 1 }).lean();
  if (!student) return null;
  if (!user.permissions.has("document:manage") && !(user.role === "mentor" && (await isAssignedMentor(user.id, studentId)))) return null;
  const [documents, types] = await Promise.all([DocumentModel.find({ ownerId: studentId }).lean(), documentTypes()]);
  const visible = [];
  for (const document of documents) {
    if (!(await canView(user, document))) continue;
    const definition = types.find((candidate) => candidate.key === document.typeKey);
    const versions = await DocumentVersionModel.find({ documentId: document._id }).sort({ version: -1 }).lean();
    visible.push({
      documentId: document._id,
      title: definition?.title ?? document.typeKey,
      slot: document.slot,
      review: document.review,
      sensitivity: definition?.sensitivity ?? "standard",
      versions: versions.map((version) => ({ id: version._id, version: version.version, scanStatus: version.scanStatus })),
    });
  }
  return { name: student.name, items: visible };
}
