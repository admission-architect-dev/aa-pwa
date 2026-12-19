import "server-only";

import { z } from "zod";

import { op } from "@/lib/db/connect";

import { LEVELS, type Level } from "../constants/university.constants";
import { countryCode } from "../schemas/catalogue.schema";
import { syncCourseCopies } from "./course-copies";
import { CourseModel, UniversityModel } from "./university.model";

/**
 * Show to students, the database part: count and switch a country's courses, a thousand at a time.
 * Shared by Admin → Universities and the laptop script (scripts/catalogue.mts, R146). Only `courses`
 * and `universities` are touched here: the laptop's database login can reach nothing else.
 */

const BATCH = 1_000;

export const visibilitySelection = z.object({
  country: countryCode,
  level: z.enum(LEVELS).nullable().default(null),
  /** true = show to students, false = hide from students. */
  active: z.boolean(),
});
export type VisibilitySelection = z.output<typeof visibilitySelection>;

/** Courses the change would touch: those of the country (and level) not already in the wanted state. */
function toChange(selection: VisibilitySelection, afterId: string | null = null): Record<string, unknown> {
  return {
    country: selection.country,
    ...(selection.level ? { level: selection.level } : {}),
    active: !selection.active,
    ...(afterId ? { _id: op({ $gt: afterId }) } : {}),
  };
}

export type VisibilityPreview = {
  country: string;
  level: Level | null;
  active: boolean;
  /** Courses that would change, and those already shown (or hidden). */
  courses: number;
  alreadyThere: number;
  /** Showing only: universities still switched off whose courses would otherwise stay hidden. */
  universitiesToSwitchOn: number;
};

export async function countVisibility(selection: VisibilitySelection): Promise<VisibilityPreview> {
  const scope = { country: selection.country, ...(selection.level ? { level: selection.level } : {}) };
  const [courses, alreadyThere] = await Promise.all([CourseModel.countDocuments(toChange(selection)), CourseModel.countDocuments({ ...scope, active: selection.active })]);
  let universitiesToSwitchOn = 0;
  if (selection.active && courses > 0) {
    const universityIds: string[] = await CourseModel.distinct("universityId", toChange(selection));
    universitiesToSwitchOn = await UniversityModel.countDocuments({ _id: op({ $in: universityIds }), active: false });
  }
  return { country: selection.country, level: selection.level, active: selection.active, courses, alreadyThere, universitiesToSwitchOn };
}

/** Switches the next thousand courses after `afterId`; null when there are none left. */
export async function switchNextBatch(selection: VisibilitySelection, afterId: string | null, userId: string, now: () => Date): Promise<{ lastId: string; courses: number; universities: number } | null> {
  const batch = await CourseModel.find(toChange(selection, afterId), { _id: 1, universityId: 1 }).sort({ _id: 1 }).limit(BATCH).lean<{ _id: string; universityId: string }[]>();
  const last = batch.at(-1);
  if (!last) return null;
  let universities = 0;
  if (selection.active) {
    // A course only shows when its university is on too.
    const universityIds = [...new Set(batch.map((course) => course.universityId))];
    const switchOn = (await UniversityModel.find({ _id: op({ $in: universityIds }), active: false }, { _id: 1 }).lean<{ _id: string }[]>()).map((university) => university._id);
    if (switchOn.length > 0) {
      const result = await UniversityModel.updateMany({ _id: op({ $in: switchOn }), active: false }, { $set: { active: true, updatedAt: now(), updatedBy: userId } });
      universities = result.modifiedCount;
      await syncCourseCopies(switchOn);
    }
  }
  const changed = await CourseModel.updateMany({ _id: op({ $in: batch.map((course) => course._id) }), active: !selection.active }, { $set: { active: selection.active, updatedAt: now(), updatedBy: userId } });
  return { lastId: last._id, courses: changed.modifiedCount, universities };
}
