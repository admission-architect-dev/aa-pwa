import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";

import { QUIZ_QUALIFICATIONS } from "@/features/profiles/constants/finder-quiz.constants";
import { getSettings } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { op } from "@/lib/db/connect";
import { getServerDeps } from "@/lib/server-deps";

import { LEVELS, type Level } from "../constants/university.constants";
import { type CountryCostGuide, feeRanges } from "../cost-guide";
import { toPkr } from "../matching";
import { LEVELS_FOR_QUALIFICATION } from "../quiz-to-search";
import { ratesAndWeights } from "./universities";
import { CourseModel } from "./university.model";

/** Refreshed every few hours; tag it to refresh sooner (e.g. after an import). */
export const COST_GUIDE_CACHE_TAG = "finder-cost-guide";

/** Known yearly fees of courses students can see, in whole PKR, per country, at the given levels (all when empty). */
export async function computeCostGuide(levels: readonly Level[]): Promise<CountryCostGuide[]> {
  const [{ rates }, settings] = await Promise.all([ratesAndWeights(), getSettings()]);
  const filter: Record<string, unknown> = { active: true, universityActive: true, tuition: op({ $ne: null }) };
  if (levels.length > 0) filter.level = op({ $in: [...levels] });
  const courses = await CourseModel.find(filter, { country: 1, tuition: 1 }).lean();
  const fees = courses.flatMap((course) => (course.tuition ? [{ country: course.country, feePkr: toPkr(course.tuition.amountMinor, course.tuition.currency, rates) / 100 }] : []));
  return feeRanges(fees, settings["uni.countries"]);
}

/** Cached for hours and shared by every student (no personal data in it). */
async function cachedCostGuide(levelsKey: string): Promise<CountryCostGuide[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(COST_GUIDE_CACHE_TAG);
  await prepareDatabase(getServerDeps());
  return computeCostGuide(levelsKey ? (levelsKey.split(",") as Level[]) : []);
}

const costGuideInput = z.object({ qualification: z.enum(Object.keys(QUIZ_QUALIFICATIONS) as [keyof typeof QUIZ_QUALIFICATIONS, ...(keyof typeof QUIZ_QUALIFICATIONS)[]]).optional() });

/** Typical yearly tuition per country for the quiz's "Don't know" budget answer. */
export const costGuideDefinition = {
  name: "finder.cost-guide",
  access: { kind: "authenticated" },
  input: costGuideInput,
  handler: async (input) => {
    const levels = input.qualification ? LEVELS_FOR_QUALIFICATION[input.qualification] : [];
    // A fixed order makes one cache entry per qualification.
    const key = LEVELS.filter((level) => levels.includes(level)).join(",");
    return { countries: await cachedCostGuide(key) };
  },
} satisfies GuardDefinition<typeof costGuideInput, { countries: CountryCostGuide[] }>;
