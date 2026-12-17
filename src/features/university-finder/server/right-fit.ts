import "server-only";

import { z } from "zod";

import { ProfileModel, TestScoreModel } from "@/features/profiles/server/profile.model";
import type { GuardDefinition } from "@/lib/access/guard";
import type { SessionUser } from "@/lib/auth/session";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { HOUR_MS } from "@/lib/time/clock";

import { FOUNDATION_ROUTES, PLACEMENT_FEATURE } from "../constants/university.constants";
import { type FitReason, fitReasons } from "../fit-reasons";
import { escapeRegex, type Fit, type Rates, toPkr, type Weights } from "../matching";
import { type QuizSearch, type QuizSort, quizToSearch } from "../quiz-to-search";
import { coursesById, healCourseCopies, ratesAndWeights, scoreParts, type StudentCourse, toStudentCourse, universitiesById, visibleToStudents } from "./universities";
import { CourseModel } from "./university.model";

export const RIGHT_FIT_PAGE_SIZE = 50;
const RIGHT_FIT_GROUPS = ["rated", "unrated"] as const;
export type RightFitGroup = (typeof RIGHT_FIT_GROUPS)[number];

/** Extra filters on the results page. Each is optional; only filters we have data for. */
export const rightFitFiltersSchema = z.object({
  city: z.string().trim().max(80).optional(),
  maxYears: z.number().int().min(1).max(7).optional(),
  placementYear: z.boolean().optional(),
  foundationYear: z.boolean().optional(),
  /** Yearly tuition in PKR (whole rupees). Courses without a known fee are left out when set. */
  feeMinPkr: z.number().int().min(0).max(1_000_000_000).optional(),
  feeMaxPkr: z.number().int().min(0).max(1_000_000_000).optional(),
  fit: z.enum(["safe", "target", "reach"]).optional(),
});
export type RightFitFilters = z.output<typeof rightFitFiltersSchema>;

const rightFitInput = z.object({
  group: z.enum(RIGHT_FIT_GROUPS).default("rated"),
  page: z.number().int().min(1).max(10_000).default(1),
  /** Overrides the sort the quiz priorities chose. */
  sort: z.enum(["best_fit", "lowest_fee", "shortest"]).optional(),
  filters: rightFitFiltersSchema.default({}),
});

export type RightFitCriteria = Omit<QuizSearch, "sort"> & { sort: QuizSort; ielts: number | null; filters: RightFitFilters };

export type RightFitCounts = { rated: number; unrated: number; safe: number; target: number; reach: number };
export type RightFitResult = StudentCourse & { fit: Fit; score: number; reasons: FitReason[] };
export type RightFitPage = { quizDone: true; group: RightFitGroup; page: number; pageSize: number; counts: RightFitCounts; results: RightFitResult[] } | { quizDone: false };

/**
 * A course is rated (Safe / Target / Reach) only when we know its fee, IELTS and entry minimum,
 * and the student gave a percentage. Everything else is "Can't rate yet" and is never mixed into
 * the rated list. Fit uses the same margins as matchCourses (10+ above = Safe, 0+ = Target).
 */
export function rightFitPipeline(criteria: RightFitCriteria, rates: Rates, weights: Weights, group: RightFitGroup, page: number, pageSize = RIGHT_FIT_PAGE_SIZE): object[] {
  const { filters } = criteria;
  const match: Record<string, unknown> = { active: true, universityActive: true };
  if (criteria.levels.length > 0) match.level = op({ $in: criteria.levels });
  if (criteria.countries.length > 0) match.country = op({ $in: criteria.countries });
  if (criteria.subjects.length > 0) match.subject = op({ $in: criteria.subjects });
  if (filters.foundationYear === true) match.entryRoute = op({ $in: [...FOUNDATION_ROUTES] });
  if (filters.foundationYear === false) match.entryRoute = op({ $nin: [...FOUNDATION_ROUTES] });
  if (filters.city) match.city = op({ $regex: `^${escapeRegex(filters.city)}$`, $options: "i" });
  if (filters.maxYears !== undefined) match.durationMonths = op({ $lte: filters.maxYears * 12 });
  if (filters.placementYear === true) match.features = op({ $regex: PLACEMENT_FEATURE.source, $options: "i" });
  if (filters.placementYear === false) match.features = op({ $not: PLACEMENT_FEATURE });
  // An IELTS requirement above the student's score rules the course out; no stated requirement doesn't.
  if (criteria.ielts !== null) match.$or = [{ "english.ielts": null }, { "english.ielts": op({ $lte: criteria.ielts }) }];

  const { budgetMax, feePkr, score, titleTier } = scoreParts(criteria, rates, weights);
  const feeChecks: object[] = [];
  if (budgetMax !== null) feeChecks.push({ $or: [{ feePkr: null }, { feePkr: op({ $lte: budgetMax }) }] });
  // feePkr is in paisa (minor units × rate); the filter takes whole rupees.
  if (filters.feeMinPkr !== undefined) feeChecks.push({ feePkr: op({ $ne: null, $gte: filters.feeMinPkr * 100 }) });
  if (filters.feeMaxPkr !== undefined) feeChecks.push({ feePkr: op({ $ne: null, $lte: filters.feeMaxPkr * 100 }) });

  const known = (path: string) => ({ $isNumber: path });
  const rated = criteria.percent === null ? false : { $and: [known("$feePkr"), known("$english.ielts"), known("$academic.minPercent")] };
  const margin = criteria.percent === null ? 0 : { $subtract: [criteria.percent, "$academic.minPercent"] };
  // An aggregation comparison on server constants (not a query filter), built by a helper.
  const marginAtLeast = (points: number) => ({ $gte: [margin, points] });
  const fit = { $cond: [rated, { $switch: { branches: [{ case: marginAtLeast(10), then: "safe" }, { case: marginAtLeast(0), then: "target" }], default: "reach" } }, "unrated"] };
  const order: Record<QuizSort, Record<string, 1 | -1>> = {
    best_fit: { titleTier: -1, score: -1, _id: 1 },
    lowest_fee: { feeOrder: 1, titleTier: -1, score: -1, _id: 1 },
    shortest: { durationMonths: 1, titleTier: -1, score: -1, _id: 1 },
  };
  const inGroup = group === "rated" ? { fit: op({ $ne: "unrated" }) } : { fit: "unrated" };

  return [
    { $match: match },
    { $addFields: { feePkr } },
    ...(feeChecks.length > 0 ? [{ $match: { $and: feeChecks } }] : []),
    // Unknown fees sort last on "lowest fee".
    { $project: { score, titleTier, fit, durationMonths: 1, feeOrder: { $ifNull: ["$feePkr", Number.MAX_SAFE_INTEGER] } } },
    ...(filters.fit ? [{ $match: { fit: op({ $in: [filters.fit, "unrated"] }) } }] : []),
    {
      $facet: {
        counts: [{ $group: { _id: "$fit", n: { $sum: 1 } } }],
        page: [{ $match: inGroup }, { $sort: order[criteria.sort] }, { $skip: (page - 1) * pageSize }, { $limit: pageSize }],
      },
    },
  ];
}

/** Counts per group. A fit filter narrows the rated list only; "Can't rate yet" keeps its count. */
function countsFrom(rows: { _id: string; n: number }[]): RightFitCounts {
  const by = Object.fromEntries(rows.map((row) => [row._id, row.n])) as Partial<Record<Fit | "unrated", number>>;
  const counts = { safe: by.safe ?? 0, target: by.target ?? 0, reach: by.reach ?? 0, unrated: by.unrated ?? 0 };
  return { ...counts, rated: counts.safe + counts.target + counts.reach };
}

export async function runRightFit(criteria: RightFitCriteria, now: Date, group: RightFitGroup, page: number): Promise<{ counts: RightFitCounts; results: RightFitResult[] }> {
  await healCourseCopies();
  const { rates, weights } = await ratesAndWeights();
  const [facet] = await CourseModel.aggregate<{ counts: { _id: string; n: number }[]; page: { _id: string; score: number; fit: Fit | "unrated" }[] }>(rightFitPipeline(criteria, rates, weights, group, page) as never);
  const ranked = facet?.page ?? [];
  const courses = await coursesById(ranked.map((item) => item._id));
  const universities = await universitiesById([...courses.values()].map((course) => course.universityId));
  const results = ranked.flatMap((item) => {
    const course = courses.get(item._id);
    const university = course ? universities.get(course.universityId) : undefined;
    if (!course || !visibleToStudents(course, university)) return [];
    const feePkr = course.tuition ? Math.round(toPkr(course.tuition.amountMinor, course.tuition.currency, rates) / 100) : null;
    const reasons = fitReasons(
      { minPercent: course.academic?.minPercent ?? null, minIelts: course.english?.ielts ?? null, feePkr, features: course.features ?? [], entryRoute: course.entryRoute ?? null },
      { percent: criteria.percent, ielts: criteria.ielts, budgetMaxPkr: criteria.budget && criteria.budget.maxMinor !== null ? Math.round(criteria.budget.maxMinor / 100) : null },
    );
    return [{ ...toStudentCourse(course, university, now), fit: item.fit === "unrated" ? ("unknown" as const) : item.fit, score: item.score, reasons }];
  });
  return { counts: countsFrom(facet?.counts ?? []), results };
}

const signedIn = (user: SessionUser | null): SessionUser => {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
};

/** The student's latest IELTS overall, as the finder search uses it. */
async function latestIelts(userId: string): Promise<number | null> {
  const score = await TestScoreModel.findOne({ userId, exam: "IELTS", component: "overall" }).sort({ takenOn: -1, createdAt: -1 }).lean();
  return score ? score.score : null;
}

/**
 * "Find my right fit" results, built from the student's saved quiz answers (Phase 1, step 3).
 * Before the quiz is finished it answers { quizDone: false } so the screen shows the quiz.
 */
export const rightFitDefinition = {
  name: "finder.right-fit",
  access: { kind: "authenticated" },
  input: rightFitInput,
  rateLimit: { limit: 240, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const profile = await ProfileModel.findById(user.id, { finderQuiz: 1 }).lean();
    const quiz = profile?.finderQuiz;
    if (!quiz?.completedAt) return { quizDone: false as const };
    const search = quizToSearch(quiz);
    const criteria: RightFitCriteria = { ...search, sort: input.sort ?? search.sort, ielts: await latestIelts(user.id), filters: input.filters };
    if (input.filters.placementYear === undefined && search.placementYearOnly) criteria.filters = { ...input.filters, placementYear: true };
    const { counts, results } = await runRightFit(criteria, ctx.deps.clock.now(), input.group, input.page);
    return { quizDone: true as const, group: input.group, page: input.page, pageSize: RIGHT_FIT_PAGE_SIZE, counts, results };
  },
} satisfies GuardDefinition<typeof rightFitInput, RightFitPage>;

