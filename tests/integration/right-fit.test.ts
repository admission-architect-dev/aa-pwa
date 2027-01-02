import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { TestScoreModel } from "@/features/profiles/server/profile.model";
import { saveFinderQuizDefinition } from "@/features/university-finder/server/finder-quiz";
import { ratesAndWeights } from "@/features/university-finder/server/universities";
import { rightFitDefinition, rightFitPipeline } from "@/features/university-finder/server/right-fit";
import { CourseModel, UniversityModel } from "@/features/university-finder/server/university.model";
import type { SessionUser } from "@/lib/auth/session";
import { newId } from "@/lib/db/base-schema";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-17T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];

const QUIZ = {
  qualification: "fsc_alevels",
  result: "75%",
  interests: ["computers_tech"],
  budgetBand: "dont_know",
  scholarshipNeed: "no",
  englishTest: "have_score",
  anyCountry: true,
  countries: [],
  priorities: [],
  preferredStart: "not_sure",
};

type CourseSeed = { name: string; level?: string; city?: string; fee?: number | null; currency?: string; ielts?: number | null; minPercent?: number | null; months?: number; features?: string[]; entryRoute?: string | null; subject?: string; country?: string };

async function seed(courses: CourseSeed[]) {
  const now = time.clock.now();
  const uni = { _id: newId(), name: "Fit University", country: "GB", city: "Leeds", website: "https://www.fit.ac.uk", rankings: [{ source: "QS", year: 2026, rank: 300 }], internal: { notes: "", pathwayProvider: null, commissionPercent: null, partner: false }, active: true, createdAt: now, updatedAt: now, updatedBy: "seed" };
  await UniversityModel.collection.insertOne(uni as never);
  await CourseModel.collection.insertMany(
    courses.map((course, index) => ({
      _id: newId(),
      universityId: uni._id,
      universityName: uni.name,
      country: course.country ?? "GB",
      city: course.city ?? "Leeds",
      name: course.name,
      level: course.level ?? "bachelors",
      subject: course.subject ?? "computer-science",
      durationMonths: course.months ?? 36,
      intakes: [9],
      tuition: course.fee === null || course.fee === undefined ? null : { amountMinor: course.fee * 100, currency: course.currency ?? "GBP", academicYear: "2026/27", sourceUrl: "https://www.fit.ac.uk/fees", verifiedOn: new Date("2026-10-01") },
      english: { ielts: course.ielts === undefined ? 6 : course.ielts, note: "" },
      academic: { minPercent: course.minPercent === undefined ? 60 : course.minPercent, note: "" },
      deadline: null,
      courseUrl: `https://www.fit.ac.uk/c${index}`,
      internalNotes: "",
      active: true,
      entryRoute: course.entryRoute === undefined ? "direct" : course.entryRoute,
      qualificationType: null,
      campus: "",
      features: course.features ?? [],
      externalIds: { ukprn: null, courseId: null, ucasCode: null },
      externalKey: null,
      feeReviewNote: null,
      universityActive: true,
      bestRank: 300,
      createdAt: now,
      updatedAt: now,
    })) as never[],
  );
}

const names = (results: { courseName: string }[]) => results.map((result) => result.courseName);

describe("Find my right fit: filters, sorts and groups (Phase 1, step 3)", () => {
  let stop: () => Promise<void>;
  let student: SessionUser;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
    await CourseModel.createIndexes();
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    await Promise.all(["universities", "courses", "profiles", "test_scores", "rate_limits"].map((name) => mongoose.connection.collection(name).deleteMany({})));
    student = await makeUser("student");
  });

  const finishQuiz = async (extra: Record<string, unknown> = {}) => expectOk(await runAs(saveFinderQuizDefinition, { answers: { ...QUIZ, ...extra }, complete: true }, student, deps));
  const results = async (input: Record<string, unknown> = {}) => {
    const page = expectOk(await runAs(rightFitDefinition, input, student, deps));
    if (!page.quizDone) throw new Error("quiz not done");
    return page;
  };

  it("says the quiz isn't done until it is finished", async () => {
    expect(expectOk(await runAs(rightFitDefinition, {}, student, deps))).toEqual({ quizDone: false });
    expectOk(await runAs(saveFinderQuizDefinition, { answers: { qualification: "bachelors" } }, student, deps));
    expect(expectOk(await runAs(rightFitDefinition, {}, student, deps))).toEqual({ quizDone: false });
  });

  it("rates only courses with fee, IELTS and entry minimum; the rest are 'Can't rate yet' and never mixed in", async () => {
    await seed([
      { name: "BSc Computer Science Safe", minPercent: 60, fee: 20_000 },
      { name: "BSc Computer Science Target", minPercent: 70, fee: 20_000 },
      { name: "BSc Computer Science Reach", minPercent: 80, fee: 20_000 },
      { name: "BSc Computing No Fee", fee: null },
      { name: "BSc Computing No IELTS", ielts: null, fee: 20_000 },
      { name: "BSc Computing No Minimum", minPercent: null, fee: 20_000 },
    ]);
    await finishQuiz();
    const rated = await results();
    expect(rated.counts).toEqual({ rated: 3, unrated: 3, safe: 1, target: 1, reach: 1 });
    expect(rated.results.map((result) => [result.courseName, result.fit])).toEqual([
      ["BSc Computer Science Safe", "safe"],
      ["BSc Computer Science Target", "target"],
      ["BSc Computer Science Reach", "reach"],
    ]);
    // Step 4: every rated course has 2–4 reasons, and the grade reason matches its label.
    const gradeFor = { safe: "met", target: "met", reach: ["close", "not_met"] } as const;
    for (const result of rated.results) {
      expect(result.reasons.length).toBeGreaterThanOrEqual(2);
      expect(result.reasons.length).toBeLessThanOrEqual(4);
      const grade = result.reasons.find((reason) => reason.type === "grades");
      expect([gradeFor[result.fit as keyof typeof gradeFor]].flat()).toContain(grade?.result);
      expect(result.reasons.find((reason) => reason.type === "english")?.result).toBe("missing");
    }
    const unrated = await results({ group: "unrated" });
    expect(unrated.results.every((result) => result.fit === "unknown")).toBe(true);
    expect(names(unrated.results).sort()).toEqual(["BSc Computing No Fee", "BSc Computing No IELTS", "BSc Computing No Minimum"]);
  });

  it("without a typed percentage nothing is rated (never guessed)", async () => {
    await seed([{ name: "BSc Computer Science", fee: 20_000 }]);
    await finishQuiz({ result: "AAB" });
    expect((await results()).counts).toEqual({ rated: 0, unrated: 1, safe: 0, target: 0, reach: 0 });
  });

  it("each filter works on its own and combined", async () => {
    await seed([
      { name: "BSc Computer Science Leeds", city: "Leeds", months: 36, fee: 15_000, features: ["placement year option"] },
      { name: "BSc Computer Science London", city: "London", months: 48, fee: 30_000, entryRoute: "includes_foundation" },
      { name: "BSc Computer Science Leeds Sandwich", city: "leeds", months: 48, fee: 25_000, features: ["Sandwich year"], entryRoute: "foundation_available" },
      { name: "BSc Computing Unknown Fee", city: "Leeds", months: 36, fee: null },
    ]);
    await finishQuiz();
    const all = async (filters: Record<string, unknown>) => {
      const [rated, unrated] = await Promise.all([results({ filters }), results({ filters, group: "unrated" })]);
      return [...names(rated.results), ...names(unrated.results)].sort();
    };
    expect(await all({ city: "LEEDS" })).toEqual(["BSc Computer Science Leeds", "BSc Computer Science Leeds Sandwich", "BSc Computing Unknown Fee"]);
    expect(await all({ maxYears: 3 })).toEqual(["BSc Computer Science Leeds", "BSc Computing Unknown Fee"]);
    expect(await all({ placementYear: true })).toEqual(["BSc Computer Science Leeds", "BSc Computer Science Leeds Sandwich"]);
    expect(await all({ foundationYear: true })).toEqual(["BSc Computer Science Leeds Sandwich", "BSc Computer Science London"]);
    expect(await all({ foundationYear: false })).toEqual(["BSc Computer Science Leeds", "BSc Computing Unknown Fee"]);
    // A fee range (whole rupees) leaves out courses whose fee we don't know.
    const { rates } = await ratesAndWeights();
    const pkr = (gbp: number) => Math.round(gbp * rates.GBP);
    expect(await all({ feeMinPkr: pkr(20_000), feeMaxPkr: pkr(28_000) })).toEqual(["BSc Computer Science Leeds Sandwich"]);
    expect(await all({ city: "Leeds", placementYear: true, maxYears: 4, foundationYear: true })).toEqual(["BSc Computer Science Leeds Sandwich"]);
    expect(await all({ city: "Le.*" })).toEqual([]);
  });

  it("the fit filter narrows the rated list; 'Can't rate yet' keeps its count", async () => {
    await seed([
      { name: "BSc CS Safe", minPercent: 60, fee: 20_000 },
      { name: "BSc CS Reach", minPercent: 80, fee: 20_000 },
      { name: "BSc CS Unrated", fee: null },
    ]);
    await finishQuiz();
    const safe = await results({ filters: { fit: "safe" } });
    expect(names(safe.results)).toEqual(["BSc CS Safe"]);
    expect(safe.counts).toMatchObject({ rated: 1, unrated: 1 });
  });

  it("sorts by best fit (title matches first), lowest fee (unknown last) and shortest", async () => {
    await seed([
      { name: "BA Concept Art and Experience Design", fee: 9_000, months: 48, minPercent: 40 },
      { name: "BSc Computer Science", fee: 30_000, months: 36, minPercent: 70 },
      { name: "BSc Software Engineering", fee: 20_000, months: 24, minPercent: 70 },
    ]);
    await finishQuiz();
    expect(names((await results()).results)).toEqual(["BSc Computer Science", "BSc Software Engineering", "BA Concept Art and Experience Design"]);
    expect(names((await results({ sort: "lowest_fee" })).results)).toEqual(["BA Concept Art and Experience Design", "BSc Software Engineering", "BSc Computer Science"]);
    expect(names((await results({ sort: "shortest" })).results)).toEqual(["BSc Software Engineering", "BSc Computer Science", "BA Concept Art and Experience Design"]);
    // The quiz's "Lowest cost" priority picks the same order without asking.
    await finishQuiz({ priorities: ["lowest_cost"] });
    expect(names((await results()).results)[0]).toBe("BA Concept Art and Experience Design");
  });

  it("sorts and filters New Zealand, Malaysian and Turkish fees by their value in rupees", async () => {
    // In rupees: GBP 7,100,000 · NZD 5,920,000 · MYR 3,960,000 · TRY 2,680,000 (the reverse of the plain numbers).
    await seed([
      { name: "BSc Computer Science UK", fee: 20_000 },
      { name: "BSc Computer Science NZ", fee: 40_000, currency: "NZD" },
      { name: "BSc Computer Science MY", fee: 60_000, currency: "MYR" },
      { name: "BSc Computer Science TR", fee: 500_000, currency: "TRY" },
    ]);
    await finishQuiz();
    const page = await results({ sort: "lowest_fee" });
    expect(names(page.results).map((name) => name.slice(-2))).toEqual(["TR", "MY", "NZ", "UK"]);
    const within = async (filters: Record<string, number>) => names((await results({ sort: "lowest_fee", filters })).results).map((name) => name.slice(-2));
    expect(await within({ feeMaxPkr: 4_000_000 })).toEqual(["TR", "MY"]);
    expect(await within({ feeMinPkr: 3_000_000, feeMaxPkr: 6_000_000 })).toEqual(["MY", "NZ"]);
  });

  it("treats a fee of 0 as a real fee: first on lowest fee, inside every fee filter, and never as a missing fee", async () => {
    await seed([
      { name: "BSc Computer Science Paid", fee: 9_000, currency: "EUR", country: "DE" },
      { name: "BSc Computer Science Missing", fee: null, country: "DE" },
      { name: "BSc Computer Science Free", fee: 0, currency: "EUR", country: "DE" },
    ]);
    await finishQuiz({ budgetBand: "under_30_lakh" });
    const page = await results({ sort: "lowest_fee" });
    expect(names(page.results)[0]).toBe("BSc Computer Science Free");
    expect(page.results[0]?.tuition?.amountMinor).toBe(0);
    expect(page.results[0]?.reasons.find((reason) => reason.type === "budget")).toMatchObject({ result: "met", values: { feePkr: 0 } });
    expect(names((await results({ sort: "lowest_fee", group: "unrated" })).results)).toEqual(["BSc Computer Science Missing"]);
    for (const filters of [{ feeMaxPkr: 0 }, { feeMinPkr: 0, feeMaxPkr: 1_000 }]) expect(names((await results({ filters })).results)).toEqual(["BSc Computer Science Free"]);
    expect(names((await results({ filters: { feeMinPkr: 1 } })).results)).not.toContain("BSc Computer Science Free");
  });

  it("uses the qualification's levels, the interests' subjects and the student's IELTS", async () => {
    await seed([
      { name: "BSc Computer Science", level: "bachelors", fee: 20_000 },
      { name: "Foundation Computing", level: "foundation", fee: 10_000 },
      { name: "HND Computing", level: "diploma", fee: 10_000 },
      { name: "MSc Computer Science", level: "masters", fee: 25_000 },
      { name: "BA Business", level: "bachelors", subject: "business", fee: 20_000 },
      { name: "BSc Computing IELTS 7.5", level: "bachelors", fee: 20_000, ielts: 7.5 },
    ]);
    await TestScoreModel.collection.insertOne({ _id: newId() as never, userId: student.id, exam: "IELTS", component: "overall", score: 6.5, takenOn: "2026-10-01", source: "self_reported", verifiedBy: null, createdAt: new Date(), updatedAt: new Date() });
    await finishQuiz();
    const page = await results();
    expect(names(page.results).sort()).toEqual(["BSc Computer Science", "Foundation Computing", "HND Computing"]);
  });

  it("uses the compound index, and stays quick over thousands of courses", async () => {
    await seed(Array.from({ length: 5_000 }, (_, index) => ({ name: `BSc Course ${index}`, fee: index % 3 === 0 ? null : 15_000 + (index % 50) * 100, minPercent: index % 4 === 0 ? null : 50 + (index % 30) })));
    await finishQuiz();
    const started = performance.now();
    const page = await results();
    const elapsed = performance.now() - started;
    expect(page.counts.rated + page.counts.unrated).toBe(5_000);
    expect(page.results).toHaveLength(50);
    expect(page.results.every((result) => result.fit !== "unknown")).toBe(true);
    expect(elapsed).toBeLessThan(3_000);
    const { rates, weights } = await ratesAndWeights();
    const criteria = { levels: ["bachelors" as const], entryRoutes: [] as [], countries: ["GB"], subjects: ["computer-science" as const], budget: null, percent: 75, intakeMonth: null, sort: "best_fit" as const, placementYearOnly: false, ielts: null, filters: {} };
    const plan = JSON.stringify(await CourseModel.aggregate(rightFitPipeline(criteria, rates, weights, "rated", 1) as never).explain());
    expect(plan).toContain("active_1_universityActive_1_level_1_country_1_subject_1_entryRoute_1");
  });
});
