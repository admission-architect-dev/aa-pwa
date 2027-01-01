import mongoose from "mongoose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ENTRY_ROUTES, type EntryRoute, type FeeCurrency, type Level } from "@/features/university-finder/constants/university.constants";
import { matchCourses, type MatchCourse, SUBJECT_KEYS, type SubjectKey } from "@/features/university-finder/matching";
import { catalogueImportTuning } from "@/features/university-finder/server/catalogue-import";
import { previewVisibilityDefinition, startVisibilityDefinition, stepVisibilityDefinition } from "@/features/university-finder/server/catalogue-visibility";
import { VisibilityJobModel } from "@/features/university-finder/server/catalogue-visibility.model";
import { ratesAndWeights, saveUniversityDefinition, searchDefinition, searchPipeline } from "@/features/university-finder/server/universities";
import { CourseModel, UniversityModel } from "@/features/university-finder/server/university.model";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import type { SessionUser } from "@/lib/auth/session";
import { newId } from "@/lib/db/base-schema";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

/**
 * Go-live: the whole UK catalogue (about 27,000 courses) visible to students, fees filling in
 * over time. Search ranks every match in MongoDB (no capped list), a page at a time, and admins
 * switch whole countries on or off in batches.
 */

const time = movableClock("2026-12-15T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];

/** Deterministic pseudo-random numbers (mulberry32), so every run seeds the same catalogue. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type SeedOptions = { universities: number; courses: number; seed?: number; country?: string; levels?: Level[]; active?: boolean; universitiesActive?: boolean; copies?: boolean };

const SEED_TITLES = ["BSc Computer Science", "BA Concept Art and Experience Design", "BSc Software Engineering", "MBA Business", "BSc Computing and IT", "Course"];

/**
 * Raw inserts (as a large import would leave them): universities with rankings, courses with
 * a mix of fees (some missing), English and grade requirements, intakes, subjects and routes.
 */
async function seedCatalogue(options: SeedOptions) {
  const next = random(options.seed ?? 1);
  const pick = <T,>(values: readonly T[]) => values[Math.floor(next() * values.length)]!;
  const now = time.clock.now();
  const universities = Array.from({ length: options.universities }, (_, index) => {
    const rank = next() < 0.8 ? 1 + Math.floor(next() * 1_500) : null;
    return {
      _id: newId(),
      name: `Seed University ${options.seed ?? 1}-${index}`,
      country: options.country ?? "GB",
      city: "Leeds",
      website: `https://www.seed${index}.ac.uk`,
      rankings: rank ? [{ source: "QS", year: 2026, rank }] : [],
      internal: { notes: "", pathwayProvider: null, commissionPercent: null, partner: false },
      active: options.universitiesActive ?? next() < 0.95,
      createdAt: now,
      updatedAt: now,
      updatedBy: "seed",
    };
  });
  await UniversityModel.collection.insertMany(universities as never[]);
  const currencies: FeeCurrency[] = ["GBP", "GBP", "GBP", "USD", "EUR"];
  const levels = options.levels ?? (["bachelors", "masters"] as Level[]);
  const courses = Array.from({ length: options.courses }, (_, index) => {
    const university = universities[index % universities.length]!;
    const fee = next() < 0.7 ? { amountMinor: (9_000 + Math.floor(next() * 30_000)) * 100, currency: pick(currencies), academicYear: "2026/27", sourceUrl: `${university.website}/fees`, verifiedOn: new Date("2026-10-01") } : null;
    const copies = options.copies === false ? {} : { universityActive: university.active, bestRank: university.rankings[0]?.rank ?? null };
    return {
      _id: newId(),
      universityId: university._id,
      universityName: university.name,
      country: university.country,
      city: university.city,
      // Index-based (no draw from the random sequence), so the seeded data is otherwise unchanged.
      name: `${SEED_TITLES[index % SEED_TITLES.length]} ${index}`,
      level: pick(levels),
      subject: next() < 0.1 ? null : pick(SUBJECT_KEYS),
      durationMonths: 36,
      intakes: next() < 0.5 ? [9] : next() < 0.5 ? [1, 9] : [],
      tuition: fee,
      english: { ielts: next() < 0.3 ? null : pick([5.5, 6, 6.5, 7, 7.5]), note: "" },
      academic: { minPercent: next() < 0.3 ? null : 45 + Math.floor(next() * 40), note: "" },
      deadline: null,
      courseUrl: `${university.website}/course-${index}`,
      internalNotes: "SECRET-COURSE-NOTE",
      active: options.active ?? next() < 0.97,
      entryRoute: next() < 0.2 ? null : pick(ENTRY_ROUTES),
      qualificationType: null,
      campus: "",
      features: [],
      externalIds: { ukprn: null, courseId: null, ucasCode: null },
      externalKey: null,
      feeReviewNote: fee ? null : "SECRET-FEE-REVIEW-NOTE",
      createdAt: now,
      updatedAt: now,
      updatedBy: "seed",
      ...copies,
    };
  });
  for (let start = 0; start < courses.length; start += 5_000) await CourseModel.collection.insertMany(courses.slice(start, start + 5_000) as never[]);
  return { universities, courses };
}

/** The reference ranking: matchCourses (the pure UNI-01 rules) over every visible course, no cap. */
type Criteria = Parameters<typeof searchPipeline>[0];

async function referenceRanking(criteria: Criteria) {
  const { rates, weights } = await ratesAndWeights();
  const visibleUniversities = new Set((await UniversityModel.find({ active: true }, { _id: 1 }).lean<{ _id: string }[]>()).map((university) => university._id));
  const docs = await CourseModel.find({ active: true }).lean();
  const candidates: MatchCourse[] = docs
    .filter((course) => visibleUniversities.has(course.universityId))
    .filter((course) => criteria.entryRoutes.length === 0 || (course.entryRoute !== null && criteria.entryRoutes.includes(course.entryRoute)))
    .map((course) => ({
      id: course._id,
      name: course.name,
      universityName: course.universityName,
      country: course.country,
      level: course.level,
      subject: course.subject,
      tuitionMinor: course.tuition?.amountMinor ?? null,
      currency: course.tuition?.currency ?? null,
      intakes: course.intakes,
      minIelts: course.english?.ielts ?? null,
      minPercent: course.academic?.minPercent ?? null,
      bestRank: course.bestRank ?? null,
    }));
  return matchCourses(candidates, criteria, weights, rates, Number.POSITIVE_INFINITY);
}

const CRITERIA_SETS: Criteria[] = [
  { countries: ["GB"], level: "bachelors", subjects: [], percent: 72, budget: { minMinor: 0, maxMinor: 9_000_000_00, currency: "PKR" }, ielts: 6.5, intakeMonth: 9, entryRoutes: [] },
  { countries: ["GB"], level: "masters", subjects: ["computer-science", "business"], percent: null, budget: null, ielts: null, intakeMonth: null, entryRoutes: [] },
  { countries: [], level: "bachelors", subjects: ["engineering"], percent: 55, budget: { minMinor: 0, maxMinor: 25_000_00, currency: "USD" }, ielts: 7, intakeMonth: 1, entryRoutes: ["includes_foundation", "foundation_available"] },
  { countries: ["GB"], level: "masters", subjects: [], percent: 90, budget: { minMinor: 0, maxMinor: 0, currency: "PKR" }, ielts: 5.5, intakeMonth: null, entryRoutes: ["direct"] },
  // QA 17 Dec: typed words first, then a subject word in the title, then the rest.
  { countries: [], level: "bachelors", subjects: ["computer-science"], percent: 60, budget: null, ielts: null, intakeMonth: null, entryRoutes: [], titleQuery: "Computer science" },
  { countries: [], level: "bachelors", subjects: [], percent: null, budget: null, ielts: null, intakeMonth: null, entryRoutes: [], titleQuery: "Computer science" },
  // R157: words that aren't a known subject filter on the title, with the IELTS filter alongside.
  { countries: ["GB"], level: "bachelors", subjects: [], percent: 60, budget: null, ielts: 6.5, intakeMonth: null, entryRoutes: [], titleQuery: "experience concept", titleWords: ["experience", "concept"] },
];

function clearAll() {
  return Promise.all(
    ["universities", "courses", "catalogue_visibility_jobs", "audit_entries", "rate_limits"].map((name) => mongoose.connection.collection(name).deleteMany({})),
  );
}

describe("catalogue go-live", () => {
  let stop: () => Promise<void>;
  let student: SessionUser;
  let admin: SessionUser;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
    await CourseModel.createIndexes();
    await VisibilityJobModel.createIndexes();
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2026-12-15T09:00:00Z");
    await clearAll();
    student = await makeUser("student");
    admin = await makeUser("admin");
  });
  afterEach(() => {
    catalogueImportTuning.stepBudgetMs = 8_000;
  });

  describe("search at scale", () => {
    it("MongoDB ranks every match exactly as matchCourses would, over thousands of courses, with no cap", async () => {
      await seedCatalogue({ universities: 120, courses: 4_000, seed: 7 });
      // Some courses charge nothing: 0 is a real fee and must rank the same in both.
      await CourseModel.collection.updateMany({ tuition: { $ne: null }, intakes: 1 } as never, { $set: { "tuition.amountMinor": 0 } });
      expect(await CourseModel.countDocuments({ "tuition.amountMinor": 0 })).toBeGreaterThan(50);
      const { rates, weights } = await ratesAndWeights();
      for (const criteria of CRITERIA_SETS) {
        const expected = await referenceRanking(criteria);
        const [facet] = await CourseModel.aggregate<{ total: { n: number }[]; page: { _id: string; score: number }[] }>(searchPipeline(criteria, rates, weights, 1, 100_000) as never);
        expect(facet?.total[0]?.n ?? 0, JSON.stringify(criteria)).toBe(expected.length);
        expect(facet?.page.map((item) => [item._id, item.score])).toEqual(expected.map((match) => [match.id, match.score]));
        expect(expected.length, "each criteria set should match something").toBeGreaterThan(0);
      }
    });

    it("pages of 50 follow the full ranking with a total, and a strong match far down the collection is never missed", async () => {
      await seedCatalogue({ universities: 60, courses: 3_000, seed: 3 });
      // Inserted last (highest _id), so any read-the-first-N-then-rank approach would miss it.
      const [best] = (await seedCatalogue({ universities: 1, courses: 1, seed: 99, levels: ["bachelors"], active: true, universitiesActive: true })).courses;
      await CourseModel.collection.updateOne({ _id: best!._id as never }, { $set: { subject: "computer-science", "academic.minPercent": 40, "english.ielts": null, intakes: [9], bestRank: 1, tuition: { amountMinor: 1_000_00, currency: "GBP", academicYear: "2026/27", sourceUrl: "https://www.seed0.ac.uk/fees", verifiedOn: new Date("2026-10-01") } } });

      const criteria = { countries: ["GB"], level: "bachelors" as const, subjects: [] as SubjectKey[], percent: 75, budget: { minMinor: 0, maxMinor: 10_000_000_00, currency: "PKR" as const }, ielts: 6.5, intakeMonth: 9, entryRoutes: [] as EntryRoute[] };
      const expected = await referenceRanking(criteria);
      expect(expected[0]?.id).toBe(best!._id);
      const input = { countries: ["GB"], level: "bachelors", grade: { system: "percentage", score: 75 }, budget: criteria.budget, ielts: 6.5, intakeMonth: 9 };
      const pages = [];
      for (const page of [1, 2, 3]) pages.push(expectOk(await runAs(searchDefinition, { ...input, page }, student, deps)));
      expect(pages[0]!.total).toBe(expected.length);
      expect(pages[0]!.results[0]?.courseId).toBe(best!._id);
      expect(pages.map((page) => page.page)).toEqual([1, 2, 3]);
      expect(pages.flatMap((page) => page.results.map((result) => result.courseId))).toEqual(expected.slice(0, 150).map((match) => match.id));
      expect(pages.flatMap((page) => page.results.map((result) => result.score))).toEqual(expected.slice(0, 150).map((match) => match.score));
      // Reasons and fit still come with each result; staff-only notes never do.
      expect(pages[1]!.results.every((result) => result.reasons.length > 0 && result.fit !== undefined)).toBe(true);
      expect(JSON.stringify(pages)).not.toMatch(/SECRET/);
      const past = expectOk(await runAs(searchDefinition, { ...input, page: Math.ceil(expected.length / 50) + 1 }, student, deps));
      expect(past).toMatchObject({ results: [], total: expected.length });
      expect(await runAs(searchDefinition, { ...input, page: 0 }, student, deps)).toMatchObject({ ok: false, status: 400 });
    });

    it("courses saved before the copies existed are healed on the next search; switching a university off hides its courses", async () => {
      const { universities, courses } = await seedCatalogue({ universities: 3, courses: 30, seed: 5, levels: ["masters"], active: true, universitiesActive: true, copies: false });
      expect(await CourseModel.collection.countDocuments({ universityActive: { $exists: false } })).toBe(30);
      const input = { countries: ["GB"], level: "masters" };
      expect(expectOk(await runAs(searchDefinition, input, student, deps)).total).toBe(30);
      expect(await CourseModel.collection.countDocuments({ universityActive: { $exists: false } })).toBe(0);
      const healed = await CourseModel.findById(courses[0]!._id).lean();
      expect(healed).toMatchObject({ universityActive: true, bestRank: universities[0]!.rankings[0]?.rank ?? null });

      const editor = await makeUser("content_editor");
      const off = universities[1]!;
      expectOk(await runAs(saveUniversityDefinition, { universityId: off._id, name: off.name, country: "GB", city: "Leeds", website: off.website, rankings: [], internal: off.internal, active: false }, editor, deps));
      const after = expectOk(await runAs(searchDefinition, input, student, deps));
      expect(after.total).toBe(20);
      expect(after.results.some((result) => result.universityName === off.name)).toBe(false);
    });

    it("performance: 30,000+ active courses, filtered by index and ranked in MongoDB, answer within a second", async () => {
      await seedCatalogue({ universities: 300, courses: 31_000, seed: 11, active: true, universitiesActive: true });
      expect(await CourseModel.countDocuments({ active: true })).toBe(31_000);
      const queries = {
        "broad: GB bachelors, page 1": { countries: ["GB"], level: "bachelors" },
        "broad: GB bachelors, page 200": { countries: ["GB"], level: "bachelors", page: 200 },
        "subject + grade + budget + IELTS + intake": { countries: ["GB"], level: "masters", subjects: ["business"], grade: { system: "cgpa_4", score: 3.1 }, budget: { minMinor: 0, maxMinor: 8_000_000_00, currency: "PKR" }, ielts: 6.5, intakeMonth: 9 },
        "foundation routes only": { countries: ["GB"], level: "bachelors", entryRoutes: ["includes_foundation", "foundation_available"] },
      } as const;
      // One warm-up so the first timing doesn't include connection and settings start-up.
      expectOk(await runAs(searchDefinition, queries["broad: GB bachelors, page 1"], student, deps));
      const timings: Record<string, number> = {};
      for (const [label, input] of Object.entries(queries)) {
        const runs: number[] = [];
        for (let run = 0; run < 3; run += 1) {
          const started = performance.now();
          const result = expectOk(await runAs(searchDefinition, input, student, deps));
          runs.push(performance.now() - started);
          expect(result.total).toBeGreaterThan(0);
        }
        timings[label] = Math.round(runs.sort((a, b) => a - b)[1]!);
      }
      console.info(`[perf] search over 31,000 active courses (median of 3, ms): ${JSON.stringify(timings)}`);
      for (const [label, ms] of Object.entries(timings)) expect(ms, label).toBeLessThan(1_000);

      // The filter is served by the search index, not a collection scan.
      const { rates, weights } = await ratesAndWeights();
      const plan = JSON.stringify(await CourseModel.aggregate(searchPipeline({ countries: ["GB"], level: "masters", subjects: ["business"], percent: 70, budget: null, ielts: null, intakeMonth: null, entryRoutes: [] }, rates, weights, 1, 50) as never).explain());
      expect(plan).toContain("IXSCAN");
      expect(plan).toContain("active_1_universityActive_1_level_1_country_1_subject_1_entryRoute_1");
      expect(plan).not.toContain("COLLSCAN");
    }, 180_000);
  });

  describe("bulk show to students", () => {
    async function runToEnd(jobId: string, user = admin) {
      const steps = [];
      for (let call = 0; call < 50; call += 1) {
        const step = expectOk(await runAs(stepVisibilityDefinition, { jobId }, user, deps));
        steps.push(step);
        if (step.status === "done") return steps;
      }
      throw new Error("bulk change didn't finish");
    }

    it("preview counts, then confirm switches a country's courses on in batches, switches their universities on, and audits it", async () => {
      await seedCatalogue({ universities: 4, courses: 2_400, seed: 21, levels: ["bachelors"], active: false, universitiesActive: false });
      await seedCatalogue({ universities: 2, courses: 300, seed: 22, levels: ["masters"], active: false, universitiesActive: true });
      await seedCatalogue({ universities: 2, courses: 200, seed: 23, country: "US", levels: ["bachelors"], active: false, universitiesActive: true });

      const preview = expectOk(await runAs(previewVisibilityDefinition, { country: "GB", level: "bachelors", active: true }, admin, deps));
      expect(preview).toEqual({ country: "GB", level: "bachelors", active: true, courses: 2_400, alreadyThere: 0, universitiesToSwitchOn: 4 });
      // A preview changes nothing.
      expect(await CourseModel.countDocuments({ active: true })).toBe(0);

      catalogueImportTuning.stepBudgetMs = 0; // one batch of 1,000 per call
      const started = expectOk(await runAs(startVisibilityDefinition, { country: "GB", level: "bachelors", active: true }, admin, deps));
      expect(started).toMatchObject({ status: "running", total: 2_400, done: 0 });
      const steps = await runToEnd(started.jobId);
      expect(steps.map((step) => step.done)).toEqual([1_000, 2_000, 2_400, 2_400]);
      expect(steps.at(-1)).toMatchObject({ status: "done", total: 2_400, done: 2_400, universitiesSwitchedOn: 4 });

      expect(await CourseModel.countDocuments({ country: "GB", level: "bachelors", active: true, universityActive: true })).toBe(2_400);
      expect(await CourseModel.countDocuments({ country: "GB", level: "masters", active: true })).toBe(0);
      expect(await CourseModel.countDocuments({ country: "US", active: true })).toBe(0);
      expect(await UniversityModel.countDocuments({ country: "GB", active: true })).toBe(6);

      const audits = await AuditEntryModel.find({ targetId: started.jobId }).sort({ createdAt: 1 }).lean();
      expect(audits.map((entry) => entry.action)).toEqual(["universities.visibility_started", "universities.visibility_changed"]);
      expect(audits[1]).toMatchObject({ actor: { type: "user", id: admin.id }, after: { country: "GB", level: "bachelors", active: true, courses: 2_400, universitiesSwitchedOn: 4 } });
      // Students see them now, with "fee not listed" where there's no fee.
      const found = expectOk(await runAs(searchDefinition, { countries: ["GB"], level: "bachelors" }, student, deps));
      expect(found.total).toBe(2_400);
      expect(found.results.some((result) => result.tuition === null)).toBe(true);

      // Hiding the whole country (every level) switches courses off but leaves universities on.
      const hide = expectOk(await runAs(previewVisibilityDefinition, { country: "GB", active: false }, admin, deps));
      expect(hide).toMatchObject({ courses: 2_400, alreadyThere: 300, universitiesToSwitchOn: 0 });
      const hiding = expectOk(await runAs(startVisibilityDefinition, { country: "GB", active: false }, admin, deps));
      expect((await runToEnd(hiding.jobId)).at(-1)).toMatchObject({ status: "done", done: 2_400 });
      expect(await CourseModel.countDocuments({ country: "GB", active: true })).toBe(0);
      expect(await UniversityModel.countDocuments({ country: "GB", active: true })).toBe(6);
      expect(expectOk(await runAs(searchDefinition, { countries: ["GB"], level: "bachelors" }, student, deps)).total).toBe(0);
    });

    it("only Admin and Super Admin (catalogue:import); only the starter continues a job; one bulk change at a time", async () => {
      await seedCatalogue({ universities: 2, courses: 50, seed: 31, levels: ["masters"], active: false, universitiesActive: true });
      const selection = { country: "GB", active: true };
      for (const role of ["student", "parent", "mentor", "partner", "content_editor"] as const) {
        const user = await makeUser(role);
        expect(await runAs(previewVisibilityDefinition, selection, user, deps)).toMatchObject({ ok: false, status: 403 });
        expect(await runAs(startVisibilityDefinition, selection, user, deps)).toMatchObject({ ok: false, status: 403 });
        expect(await runAs(stepVisibilityDefinition, { jobId: crypto.randomUUID() }, user, deps)).toMatchObject({ ok: false, status: 403 });
      }
      expect(await runAs(previewVisibilityDefinition, selection, null, deps)).toMatchObject({ ok: false, status: 401 });
      expect(await runAs(previewVisibilityDefinition, { country: "GBR", active: true }, admin, deps)).toMatchObject({ ok: false, status: 400 });
      expect(expectOk(await runAs(previewVisibilityDefinition, { country: "ZZ", active: true }, admin, deps))).toMatchObject({ courses: 0, alreadyThere: 0 });
      expect(await runAs(previewVisibilityDefinition, { country: "GB", level: "postdoc", active: true }, admin, deps)).toMatchObject({ ok: false, status: 400 });

      const job = expectOk(await runAs(startVisibilityDefinition, selection, admin, deps));
      const superAdmin = await makeUser("super_admin");
      expect(await runAs(stepVisibilityDefinition, { jobId: job.jobId }, superAdmin, deps)).toMatchObject({ ok: false, status: 404 });
      expect(await runAs(startVisibilityDefinition, selection, superAdmin, deps)).toMatchObject({ ok: false, status: 409 });
      // A step already running: the next call says busy and changes nothing.
      await VisibilityJobModel.updateOne({ _id: job.jobId }, { $set: { stepLockAt: time.clock.now() } });
      expect(expectOk(await runAs(stepVisibilityDefinition, { jobId: job.jobId }, admin, deps))).toMatchObject({ busy: true, done: 0 });
      expect(await CourseModel.countDocuments({ active: true })).toBe(0);
      // An abandoned job stops blocking after 30 minutes without progress.
      time.advanceMinutes(31);
      const taken = expectOk(await runAs(startVisibilityDefinition, selection, superAdmin, deps));
      expect((await runToEnd(taken.jobId, superAdmin)).at(-1)).toMatchObject({ status: "done", done: 50 });
      expect(await VisibilityJobModel.findById(job.jobId).lean()).toMatchObject({ status: "done", runLock: null });
    });

    it("two starts at the same moment: exactly one runs", async () => {
      await seedCatalogue({ universities: 1, courses: 10, seed: 41, active: false, universitiesActive: true });
      const results = await Promise.all([admin, await makeUser("admin"), await makeUser("super_admin")].map((user) => runAs(startVisibilityDefinition, { country: "GB", active: true }, user, deps)));
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.filter((result) => !result.ok && result.status === 409)).toHaveLength(2);
      expect(await VisibilityJobModel.countDocuments({ runLock: "visibility" })).toBe(1);
    });
  });
});
