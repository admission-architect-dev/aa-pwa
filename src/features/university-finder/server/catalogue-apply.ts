import "server-only";

import { csvCell } from "@/lib/files/csv";
import { op } from "@/lib/db/connect";
import type { Workbook } from "@/lib/files/xlsx";

import { type CourseOp, type ExistingCourse, type ExistingUniversity, type ImportIssue, type ImportPlan, parseCatalogue, planImport, type UniversityOp, universityKey } from "../catalogue-import";
import { COURSES_SHEET, NEEDS_REVIEW_SHEET, UNIVERSITIES_SHEET } from "../constants/catalogue-import.constants";
import { copiesOf, syncCourseCopies } from "./course-copies";
import { CourseModel, UniversityModel, type UniversityRecord } from "./university.model";

/**
 * Catalogue import, the database part: compare a workbook with the catalogue and write the changes.
 * Shared by the Admin import and the laptop script (scripts/catalogue.mts, R146), so both follow the
 * same rules. Only `courses` and `universities` are touched here: the laptop's database login can
 * reach nothing else, so keep settings, jobs and every other collection out of this file.
 */

export const OPS_PER_CHUNK = 500;
export const CATALOGUE_SHEETS = [UNIVERSITIES_SHEET, COURSES_SHEET, NEEDS_REVIEW_SHEET] as const;

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size));
  return chunks;
}

const UNIVERSITY_PROJECTION = { name: 1, country: 1, city: 1, website: 1, rankings: 1, internal: 1, active: 1 } as const;

/** The records the plan compares with: universities in the file's countries and their courses. */
async function loadExisting(plan: { countries: string[]; keys: Set<string>; externalKeys: string[] }): Promise<{ universities: ExistingUniversity[]; courses: ExistingCourse[] }> {
  const universities = plan.countries.length ? await UniversityModel.find({ country: op({ $in: plan.countries }) }, UNIVERSITY_PROJECTION).sort({ _id: 1 }).lean<ExistingUniversity[]>() : [];
  const matchedIds = universities.filter((university) => plan.keys.has(universityKey(university.name, university.country))).map((university) => university._id);
  const courses: ExistingCourse[] = [];
  for (const ids of chunk(matchedIds, 1_000)) courses.push(...(await CourseModel.find({ universityId: op({ $in: ids }) }).sort({ _id: 1 }).lean<ExistingCourse[]>()));
  // A course ID can already be on a course at a university not named in the file.
  const known = new Set(courses.map((course) => course.externalKey).filter(Boolean));
  const missing = plan.externalKeys.filter((key) => !known.has(key));
  for (const keys of chunk(missing, 5_000)) courses.push(...(await CourseModel.find({ externalKey: op({ $in: keys }) }).sort({ _id: 1 }).lean<ExistingCourse[]>()));
  return { universities, courses };
}

/** Workbook → what would change (new / updated / unchanged / error per row). Writes nothing. */
export async function planCatalogue(workbook: Workbook, parseDate: string, nextId: () => string): Promise<{ plan: ImportPlan; countries: string[] }> {
  const parsed = parseCatalogue(workbook, parseDate);
  const countries = [...new Set([...parsed.universities.map((university) => university.country), ...parsed.courses.map((course) => course.country)])];
  const keys = new Set([...parsed.universities.map((university) => university.key), ...parsed.courses.map((course) => course.universityKey)]);
  const externalKeys = parsed.courses.flatMap((course) => (course.externalKey ? [course.externalKey] : []));
  return { plan: planImport(parsed, await loadExisting({ countries, keys, externalKeys }), nextId), countries };
}

/** The list of problem rows, for Excel. */
export function issuesCsv(issues: readonly ImportIssue[]): string {
  const header = ["Sheet", "Row", "University / course", "Column", "Problem"];
  const rows = issues.map((issue) => [issue.sheet, issue.row ?? "", issue.label, issue.column ?? "", issue.message]);
  const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  return `\uFEFF${csv}`;
}

type Place = { id: string; copies: ReturnType<typeof copiesOf> };

async function placesByKey(countries: readonly string[]): Promise<Map<string, Place>> {
  const universities = await UniversityModel.find({ country: op({ $in: [...countries] }) }, { name: 1, country: 1, city: 1, active: 1, rankings: 1 }).lean<UniversityRecord[]>();
  // Oldest first, so a key shared by two records resolves the same way every time.
  return new Map(universities.reverse().map((university) => [universityKey(university.name, university.country), { id: university._id, copies: copiesOf(university) }]));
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

/** Writes a batch of university changes; returns how many couldn't be saved. */
export async function applyUniversities(items: UniversityOp[], userId: string, now: Date): Promise<number> {
  // A university added by hand since the preview is updated rather than duplicated.
  const places = await placesByKey([...new Set(items.map((item) => item.key.split("|")[0] ?? ""))]);
  const operations: Parameters<typeof CourseModel.bulkWrite>[0] = [];
  const touched: string[] = [];
  for (const item of items) {
    if (item.kind === "insert") {
      const existing = places.get(item.key);
      if (existing) {
        operations.push({ updateOne: { filter: { _id: existing.id }, update: { $set: { ...item.doc, updatedAt: now, updatedBy: userId } } } });
        touched.push(existing.id);
      } else operations.push({ updateOne: { filter: { _id: item.id }, update: { $setOnInsert: { ...item.doc, createdAt: now, updatedAt: now, updatedBy: userId } }, upsert: true } });
    } else {
      operations.push({ updateOne: { filter: { _id: item.id }, update: { $set: { ...item.set, updatedAt: now, updatedBy: userId } } } });
      touched.push(item.id);
    }
  }
  const failed = await bulk(UniversityModel, operations);
  // Courses carry copies of the name, place, active flag and best rank so search needs one query (as in saveUniversity).
  await syncCourseCopies(touched);
  return failed;
}

/** Writes a batch of course changes (after the universities); returns how many couldn't be saved. */
export async function applyCourses(items: CourseOp[], userId: string, now: Date): Promise<number> {
  const places = await placesByKey([...new Set(items.map((item) => item.universityKey.split("|")[0] ?? ""))]);
  const operations: Parameters<typeof CourseModel.bulkWrite>[0] = [];
  let failed = 0;
  for (const item of items) {
    const place = places.get(item.universityKey);
    if (!place) {
      failed += 1;
      continue;
    }
    const where = { universityId: place.id, ...place.copies };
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
