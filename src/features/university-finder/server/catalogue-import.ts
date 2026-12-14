import "server-only";

import { createHash } from "node:crypto";

import { z } from "zod";

import { csvCell } from "@/features/admin/server/reports";
import { getSettings } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { newId } from "@/lib/db/base-schema";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { readXlsx, writeXlsx, XLSX_CONTENT_TYPE, XlsxError } from "@/lib/files/xlsx";
import { HOUR_MS } from "@/lib/time/clock";

import {
  type CourseOp,
  type ExistingCourse,
  type ExistingUniversity,
  type ImportIssue,
  type ImportPlan,
  parseCatalogue,
  planImport,
  type RowResult,
  type UniversityOp,
  universityKey,
} from "../catalogue-import";
import {
  COURSE_COLUMNS,
  COURSE_EXAMPLE,
  COURSES_SHEET,
  MAX_IMPORT_BYTES,
  UNIVERSITIES_SHEET,
  UNIVERSITY_COLUMNS,
  UNIVERSITY_EXAMPLE,
} from "../constants/catalogue-import.constants";
import { COUNTRY_NAMES, ENTRY_ROUTE_LABELS, ENTRY_ROUTES, FEE_CURRENCIES, LEVEL_LABELS, LEVELS } from "../constants/university.constants";
import { SUBJECT_KEYS } from "../matching";
import { CatalogueImportModel, type CatalogueImportRecord, type ImportChunkRecord, ImportChunkModel, type ImportCounts } from "./catalogue-import.model";
import { CourseModel, UniversityModel, type UniversityRecord } from "./university.model";

/**
 * Admin → Universities → Import catalogue. Upload → preview (validated, compared, stored in
 * chunks) → confirm (applied a few chunks per request, so 50,000+ courses never time out).
 * Admin and Super Admin only ("catalogue:import").
 */

const OPS_PER_CHUNK = 500;
const ISSUES_PER_CHUNK = 2_000;
/** A preview can be confirmed for a day; its chunks are deleted after a week. */
const PREVIEW_TTL_MS = 24 * HOUR_MS;
const CHUNK_TTL_MS = 7 * 24 * HOUR_MS;
/** Work per apply request, so each one finishes well inside a serverless time limit. */
const APPLY_BUDGET_MS = 8_000;
/** A chunk claimed this long ago by a request that died is picked up again (writes are idempotent). */
const STALE_CLAIM_MS = 2 * 60 * 1000;
/** An import that made no progress for this long no longer blocks others. */
const STALE_LOCK_MS = 30 * 60 * 1000;
const PREVIEW_ROWS = 200;
export const IMPORT_LOCK = "catalogue";

function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size));
  return chunks;
}

const UNIVERSITY_PROJECTION = { name: 1, country: 1, city: 1, website: 1, rankings: 1, internal: 1, active: 1 } as const;

/** The records the plan compares with: universities in the file's countries and their courses. */
async function loadExisting(plan: { countries: string[]; keys: Set<string>; externalKeys: string[] }): Promise<{ universities: ExistingUniversity[]; courses: ExistingCourse[] }> {
  const universities = plan.countries.length ? await UniversityModel.find({ country: op({ $in: plan.countries }) }, UNIVERSITY_PROJECTION).lean<ExistingUniversity[]>() : [];
  const matchedIds = universities.filter((university) => plan.keys.has(universityKey(university.name, university.country))).map((university) => university._id);
  const courses: ExistingCourse[] = [];
  for (const ids of chunk(matchedIds, 1_000)) courses.push(...(await CourseModel.find({ universityId: op({ $in: ids }) }).lean<ExistingCourse[]>()));
  // A course ID can already be on a course at a university not named in the file.
  const known = new Set(courses.map((course) => course.externalKey).filter(Boolean));
  const missing = plan.externalKeys.filter((key) => !known.has(key));
  for (const keys of chunk(missing, 5_000)) courses.push(...(await CourseModel.find({ externalKey: op({ $in: keys }) }).lean<ExistingCourse[]>()));
  return { universities, courses };
}

// ─── Preview ───────────────────────────────────────────────────────────────

export type CataloguePreview = {
  importId: string;
  fileName: string;
  counts: ImportCounts;
  notices: string[];
  /** The first problems (the full list is in the downloadable report). */
  issues: ImportIssue[];
  issueCount: number;
  /** A sample of new and updated rows. */
  changes: RowResult[];
  canApply: boolean;
  expiresAt: string;
};

const previewInput = z.object({
  fileName: z
    .string()
    .trim()
    .max(200)
    .transform((name) => name.replace(/[^\w .()-]+/g, "_") || "catalogue.xlsx")
    .default("catalogue.xlsx"),
  body: z.instanceof(Uint8Array),
});

export const previewCatalogueImportDefinition = {
  name: "universities.catalogue-import-preview",
  access: { kind: "permission", permission: "catalogue:import" },
  input: previewInput,
  rateLimit: { limit: 30, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (input.body.length > MAX_IMPORT_BYTES) throw new AppError("FILE_TOO_LARGE", "The file is too large.");
    const now = ctx.deps.clock.now();
    let workbook: ReturnType<typeof readXlsx>;
    try {
      workbook = readXlsx(input.body, [UNIVERSITIES_SHEET, COURSES_SHEET]);
    } catch (error) {
      if (error instanceof XlsxError) throw new AppError("VALIDATION_FAILED", error.message, [{ field: "file", code: "invalid_value", message: error.message }]);
      throw error;
    }
    const parsed = parseCatalogue(workbook, now.toISOString().slice(0, 10));
    const countries = [...new Set([...parsed.universities.map((university) => university.country), ...parsed.courses.map((course) => course.country)])];
    const keys = new Set([...parsed.universities.map((university) => university.key), ...parsed.courses.map((course) => course.universityKey)]);
    const externalKeys = parsed.courses.flatMap((course) => (course.externalKey ? [course.externalKey] : []));
    const plan = planImport(parsed, await loadExisting({ countries, keys, externalKeys }), newId);

    const finderCountries = (await getSettings())["uni.countries"];
    const outside = countries.filter((code) => !finderCountries.includes(code));
    const notices = [...plan.notices];
    if (outside.length > 0) notices.push(`${outside.map((code) => COUNTRY_NAMES[code] ?? code).join(", ")} ${outside.length === 1 ? "isn't" : "aren't"} in the finder's country list yet (Admin → Settings), so students can't filter by ${outside.length === 1 ? "it" : "them"}.`);

    const importId = newId();
    const chunkExpiry = new Date(now.getTime() + CHUNK_TTL_MS);
    const chunks = storedChunks(importId, plan, chunkExpiry);
    for (const group of chunk(chunks, 10)) await ImportChunkModel.insertMany(group, { ordered: true });
    const applyChunks = chunks.filter((item) => item.kind !== "report").length;
    const expiresAt = new Date(now.getTime() + PREVIEW_TTL_MS);
    await CatalogueImportModel.create([
      {
        _id: importId,
        fileName: input.fileName,
        fileHash: createHash("sha256").update(input.body).digest("hex"),
        status: "ready",
        counts: plan.counts,
        notices,
        chunksTotal: applyChunks,
        chunksDone: 0,
        createdBy: user.id,
        createdAt: now,
        expiresAt,
        applyLock: null,
      },
    ]);
    return {
      importId,
      fileName: input.fileName,
      counts: plan.counts,
      notices,
      issues: plan.issues.slice(0, PREVIEW_ROWS),
      issueCount: plan.issues.length,
      changes: plan.rows.filter((row) => row.status === "new" || row.status === "updated").slice(0, PREVIEW_ROWS),
      canApply: applyChunks > 0,
      expiresAt: expiresAt.toISOString(),
    };
  },
} satisfies GuardDefinition<typeof previewInput, CataloguePreview>;

function storedChunks(importId: string, plan: ImportPlan, expiresAt: Date): Omit<ImportChunkRecord, "_id">[] {
  const result: Omit<ImportChunkRecord, "_id">[] = [];
  let seq = 0;
  // Universities first, then courses: apply runs them in seq order.
  for (const items of chunk(plan.universityOps, OPS_PER_CHUNK)) result.push({ importId, seq: seq++, kind: "universities", items, status: "pending", claimedAt: null, expiresAt });
  for (const items of chunk(plan.courseOps, OPS_PER_CHUNK)) result.push({ importId, seq: seq++, kind: "courses", items, status: "pending", claimedAt: null, expiresAt });
  chunk(plan.issues, ISSUES_PER_CHUNK).forEach((items, index) => result.push({ importId, seq: index, kind: "report", items, status: "done", claimedAt: null, expiresAt }));
  return result;
}

// ─── Apply ─────────────────────────────────────────────────────────────────

export type ApplyProgress = { status: CatalogueImportRecord["status"]; chunksDone: number; chunksTotal: number; counts: ImportCounts; failedWrites: number };

const importIdInput = z.object({ importId: z.uuid() });

function progressOf(record: Pick<CatalogueImportRecord, "status" | "chunksDone" | "chunksTotal" | "counts" | "failedWrites">): ApplyProgress {
  return { status: record.status, chunksDone: record.chunksDone, chunksTotal: record.chunksTotal, counts: record.counts, failedWrites: record.failedWrites ?? 0 };
}

const isDuplicateKey = (error: unknown) => error instanceof Error && "code" in error && error.code === 11000;

/** Takes the single import lock, freeing it first if the import holding it stopped making progress. */
async function startApplying(record: CatalogueImportRecord, now: Date): Promise<boolean> {
  const take = () => CatalogueImportModel.updateOne({ _id: record._id, status: "ready" }, { $set: { status: "applying", applyLock: IMPORT_LOCK, startedAt: now, lastProgressAt: now } });
  try {
    return (await take()).modifiedCount === 1;
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
  }
  const holder = await CatalogueImportModel.findOne({ applyLock: IMPORT_LOCK }).lean<CatalogueImportRecord>();
  const stale = holder && (holder.lastProgressAt ?? holder.startedAt ?? holder.createdAt).getTime() < now.getTime() - STALE_LOCK_MS;
  if (!holder || !stale) throw new AppError("INVALID_STATE", "Another catalogue import is being applied. Try again when it has finished.");
  await CatalogueImportModel.updateOne({ _id: holder._id, applyLock: IMPORT_LOCK, lastProgressAt: holder.lastProgressAt }, { $set: { status: "failed", applyLock: null, finishedAt: now } });
  try {
    return (await take()).modifiedCount === 1;
  } catch (error) {
    if (isDuplicateKey(error)) throw new AppError("INVALID_STATE", "Another catalogue import is being applied. Try again when it has finished.");
    throw error;
  }
}

async function claimChunk(importId: string, now: Date): Promise<ImportChunkRecord | "wait" | null> {
  const claimable = { $or: [{ status: "pending" as const }, { status: "applying" as const, claimedAt: op({ $lt: new Date(now.getTime() - STALE_CLAIM_MS) }) }] };
  const claim = (kind: "universities" | "courses") =>
    ImportChunkModel.findOneAndUpdate({ importId, kind, ...claimable }, { $set: { status: "applying", claimedAt: now } }, { sort: { seq: 1 }, returnDocument: "after" }).lean<ImportChunkRecord>();
  const universities = await claim("universities");
  if (universities) return universities;
  // Courses need every university written first (a double-clicked request may still be on one).
  if (await ImportChunkModel.exists({ importId, kind: "universities", status: op({ $ne: "done" as const }) })) return "wait";
  return (await claim("courses")) ?? null;
}

type Place = { id: string; name: string; country: string; city: string };

async function placesByKey(countries: readonly string[]): Promise<Map<string, Place>> {
  const universities = await UniversityModel.find({ country: op({ $in: [...countries] }) }, { name: 1, country: 1, city: 1 }).lean<Pick<UniversityRecord, "_id" | "name" | "country" | "city">[]>();
  // Oldest first, so a key shared by two records resolves the same way every time.
  return new Map(universities.reverse().map((university) => [universityKey(university.name, university.country), { id: university._id, name: university.name, country: university.country, city: university.city ?? "" }]));
}

async function bulk(model: typeof CourseModel | typeof UniversityModel, operations: Parameters<typeof CourseModel.bulkWrite>[0]): Promise<number> {
  if (operations.length === 0) return 0;
  try {
    await (model as typeof CourseModel).bulkWrite(operations, { ordered: false });
    return 0;
  } catch (error) {
    const writeErrors = (error as { writeErrors?: unknown[] }).writeErrors;
    if (!Array.isArray(writeErrors)) throw error;
    console.warn(JSON.stringify({ level: "warn", event: "catalogue_import.write_errors", count: writeErrors.length }));
    return writeErrors.length;
  }
}

async function applyUniversities(items: UniversityOp[], userId: string, now: Date): Promise<number> {
  // A university added by hand since the preview is updated rather than duplicated.
  const places = await placesByKey([...new Set(items.map((item) => item.key.split("|")[0] ?? ""))]);
  const operations: Parameters<typeof CourseModel.bulkWrite>[0] = [];
  const renamed: string[] = [];
  for (const item of items) {
    if (item.kind === "insert") {
      const existing = places.get(item.key);
      if (existing) {
        operations.push({ updateOne: { filter: { _id: existing.id }, update: { $set: { ...item.doc, updatedAt: now, updatedBy: userId } } } });
        renamed.push(existing.id);
      } else operations.push({ updateOne: { filter: { _id: item.id }, update: { $setOnInsert: { ...item.doc, createdAt: now, updatedAt: now, updatedBy: userId } }, upsert: true } });
    } else {
      operations.push({ updateOne: { filter: { _id: item.id }, update: { $set: { ...item.set, updatedAt: now, updatedBy: userId } } } });
      if (item.placeChanged) renamed.push(item.id);
    }
  }
  const failed = await bulk(UniversityModel, operations);
  // Courses carry a copy of the name and place so search needs one query (as in saveUniversity).
  if (renamed.length > 0) {
    const universities = await UniversityModel.find({ _id: op({ $in: renamed }) }, { name: 1, country: 1, city: 1 }).lean<Pick<UniversityRecord, "_id" | "name" | "country" | "city">[]>();
    for (const university of universities) await CourseModel.updateMany({ universityId: university._id }, { $set: { universityName: university.name, country: university.country, city: university.city } });
  }
  return failed;
}

async function applyCourses(items: CourseOp[], userId: string, now: Date): Promise<number> {
  const places = await placesByKey([...new Set(items.map((item) => item.universityKey.split("|")[0] ?? ""))]);
  const operations: Parameters<typeof CourseModel.bulkWrite>[0] = [];
  let failed = 0;
  for (const item of items) {
    const place = places.get(item.universityKey);
    if (!place) {
      failed += 1;
      continue;
    }
    const where = { universityId: place.id, universityName: place.name, country: place.country, city: place.city };
    if (item.kind === "update") {
      operations.push({ updateOne: { filter: { _id: item.id }, update: { $set: { ...item.set, ...where, updatedAt: now, updatedBy: userId } } } });
    } else if (item.doc.externalKey) {
      // Upsert on the external ID: a re-run, or a course created meanwhile, is updated, never duplicated.
      operations.push({ updateOne: { filter: { externalKey: item.doc.externalKey }, update: { $set: { ...item.doc, ...where, updatedAt: now, updatedBy: userId }, $setOnInsert: { _id: item.id, createdAt: now } }, upsert: true } });
    } else {
      operations.push({ updateOne: { filter: { _id: item.id }, update: { $setOnInsert: { ...item.doc, ...where, createdAt: now, updatedAt: now, updatedBy: userId } }, upsert: true } });
    }
  }
  return failed + (await bulk(CourseModel, operations));
}

export const applyCatalogueImportDefinition = {
  name: "universities.catalogue-import-apply",
  access: { kind: "permission", permission: "catalogue:import" },
  input: importIdInput,
  rateLimit: { limit: 1_000, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    // Only the person who previewed the file confirms it.
    const record = await CatalogueImportModel.findOne({ _id: input.importId, createdBy: user.id }).lean<CatalogueImportRecord>();
    if (!record) throw new AppError("NOT_FOUND", "Import not found.");
    if (record.status === "applied") return progressOf(record);
    if (record.status === "failed") throw new AppError("BUSINESS_RULE_VIOLATION", "This import stopped. Upload the file again to start a new preview.");
    if (record.status === "ready") {
      if (record.expiresAt.getTime() < now.getTime()) throw new AppError("BUSINESS_RULE_VIOLATION", "This preview has expired. Upload the file again.");
      if (await startApplying(record, now)) {
        await recordAudit({ actor: actorOf(user), action: "universities.catalogue_import_started", targetType: "catalogue_import", targetId: record._id, meta: ctx.meta, after: { fileName: record.fileName, fileHash: record.fileHash, counts: record.counts } });
      }
    }

    const started = Date.now();
    while (Date.now() - started < APPLY_BUDGET_MS) {
      const claimed = await claimChunk(record._id, now);
      if (claimed === "wait" || claimed === null) break;
      const failed = claimed.kind === "universities" ? await applyUniversities(claimed.items as UniversityOp[], user.id, now) : await applyCourses(claimed.items as CourseOp[], user.id, now);
      const done = await ImportChunkModel.updateOne({ _id: claimed._id, status: "applying" }, { $set: { status: "done" } });
      if (done.modifiedCount === 1) await CatalogueImportModel.updateOne({ _id: record._id }, { $inc: { chunksDone: 1, failedWrites: failed }, $set: { lastProgressAt: new Date(now.getTime() + (Date.now() - started)) } });
    }

    const remaining = await ImportChunkModel.countDocuments({ importId: record._id, kind: op({ $in: ["universities" as const, "courses" as const] }), status: op({ $ne: "done" as const }) });
    if (remaining === 0) {
      const finished = await CatalogueImportModel.findOneAndUpdate({ _id: record._id, status: "applying" }, { $set: { status: "applied", applyLock: null, finishedAt: now } }, { returnDocument: "after" }).lean<CatalogueImportRecord>();
      if (finished) {
        await recordAudit({
          actor: actorOf(user),
          action: "universities.catalogue_imported",
          targetType: "catalogue_import",
          targetId: record._id,
          meta: ctx.meta,
          after: { fileName: finished.fileName, fileHash: finished.fileHash, counts: finished.counts, failedWrites: finished.failedWrites ?? 0 },
        });
        return progressOf(finished);
      }
    }
    const latest = await CatalogueImportModel.findById(record._id).lean<CatalogueImportRecord>();
    if (!latest) throw new AppError("NOT_FOUND", "Import not found.");
    return progressOf(latest);
  },
} satisfies GuardDefinition<typeof importIdInput, ApplyProgress>;

// ─── Error report and template ─────────────────────────────────────────────

export type ImportFile = { filename: string; contentType: string; body: string | Uint8Array };

export const catalogueImportReportDefinition = {
  name: "universities.catalogue-import-report",
  access: { kind: "permission", permission: "catalogue:import" },
  input: importIdInput,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const record = await CatalogueImportModel.findOne({ _id: input.importId, createdBy: user.id }, { fileName: 1 }).lean<Pick<CatalogueImportRecord, "_id" | "fileName">>();
    if (!record) throw new AppError("NOT_FOUND", "Import not found.");
    const chunks = await ImportChunkModel.find({ importId: record._id, kind: "report" }).sort({ seq: 1 }).lean<ImportChunkRecord[]>();
    const issues = chunks.flatMap((item) => item.items as ImportIssue[]);
    const header = ["Sheet", "Row", "University / course", "Column", "Problem"];
    const rows = issues.map((issue) => [issue.sheet, issue.row ?? "", issue.label, issue.column ?? "", issue.message]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    const base = record.fileName.replace(/\.xlsx$/i, "").replace(/[^\w.-]+/g, "-").slice(0, 80) || "catalogue";
    return { filename: `${base}-errors.csv`, contentType: "text/csv; charset=utf-8", body: `﻿${csv}` };
  },
} satisfies GuardDefinition<typeof importIdInput, ImportFile>;

const noInput = z.object({});

/** The exact headers, one example row per sheet, and a sheet of allowed values. */
export function catalogueTemplate(): Uint8Array {
  const universityHeaders = UNIVERSITY_COLUMNS.map((column) => column.header);
  const courseHeaders = COURSE_COLUMNS.map((column) => column.header);
  return writeXlsx([
    { name: UNIVERSITIES_SHEET, header: true, rows: [universityHeaders, universityHeaders.map((header) => UNIVERSITY_EXAMPLE[header])] },
    { name: COURSES_SHEET, header: true, rows: [courseHeaders, courseHeaders.map((header) => COURSE_EXAMPLE[header])] },
    {
      name: "Read me",
      header: true,
      rows: [
        ["Column", "What to enter"],
        ["Country", "Two-letter code, e.g. GB, US, DE, HU, FR, ES, AE"],
        ["Level", LEVELS.map((level) => `${level} (${LEVEL_LABELS[level]})`).join("; ")],
        ["Subject", `${SUBJECT_KEYS.join(", ")}; blank if not known yet`],
        ["Entry route", ENTRY_ROUTES.map((route) => ENTRY_ROUTE_LABELS[route]).join("; ")],
        ["Intakes (months, e.g. 9)", "Month numbers or names, separated by commas: 9, 1 or Sep, Jan"],
        ["Tuition per year (international)", "The yearly fee, e.g. 18500. Leave blank if not known: students then see \"check current fee\""],
        ["Currency", FEE_CURRENCIES.join(", ")],
        ["Fee source URL / Fee checked on", "Required with a fee: a page on the university's own website, and the day you checked it (YYYY-MM-DD)"],
        ["Course features", "Separated by ; e.g. placement year option; year abroad option"],
        ["Active / Partner", "TRUE or FALSE. A course or university with Active = FALSE never shows to students"],
        ["Commission %", "A number from 0 to 100 (12 means 12%)"],
        ["Staff only", "Internal notes, Pathway provider, Commission %, Partner, Fee source URL and Fee checked on are never shown to students"],
        ["Matching", "Universities match on name + country. Courses match on x_UKPRN + x_course_id when given, otherwise university + course name + level. Re-importing updates; it never duplicates"],
        ["x_ columns", "x_UKPRN, x_course_id and x_ucas_code are stored; any other column starting with x_ is ignored"],
      ],
    },
  ]);
}

export const catalogueTemplateDefinition = {
  name: "universities.catalogue-import-template",
  access: { kind: "permission", permission: "catalogue:import" },
  input: noInput,
  handler: async (_input, ctx) => {
    signedIn(ctx.user);
    return { filename: "catalogue-import-template.xlsx", contentType: XLSX_CONTENT_TYPE, body: catalogueTemplate() };
  },
} satisfies GuardDefinition<typeof noInput, ImportFile>;
