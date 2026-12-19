import "server-only";

import { op } from "@/lib/db/connect";

import { CourseModel, type CourseRecord, UniversityModel, type UniversityRecord } from "./university.model";

export function bestRanking(university: Pick<UniversityRecord, "rankings"> | undefined): UniversityRecord["rankings"][number] | null {
  const sorted = [...(university?.rankings ?? [])].sort((a, b) => a.rank - b.rank || b.year - a.year);
  const best = sorted[0];
  return best ? { source: best.source, year: best.year, rank: best.rank } : null;
}

/** The fields a course copies from its university (search reads courses alone). */
export function copiesOf(university: Pick<UniversityRecord, "name" | "country" | "city" | "active" | "rankings">): Pick<CourseRecord, "universityName" | "country" | "city" | "universityActive" | "bestRank"> {
  return { universityName: university.name, country: university.country, city: university.city ?? "", universityActive: university.active, bestRank: bestRanking(university)?.rank ?? null };
}

/** Brings the copies on these universities' courses up to date (after a save, an import or a bulk switch). */
export async function syncCourseCopies(universityIds: readonly string[]): Promise<void> {
  const unique = [...new Set(universityIds)];
  for (let index = 0; index < unique.length; index += 500) {
    const universities = await UniversityModel.find({ _id: op({ $in: unique.slice(index, index + 500) }) }, { name: 1, country: 1, city: 1, active: 1, rankings: 1 }).lean<UniversityRecord[]>();
    if (universities.length === 0) continue;
    await CourseModel.bulkWrite(universities.map((university) => ({ updateMany: { filter: { universityId: university._id }, update: { $set: copiesOf(university) } } })), { ordered: false });
  }
}
