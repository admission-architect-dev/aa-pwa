import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { BookingModel } from "@/features/bookings/server/booking.model";
import { ProfileModel } from "@/features/profiles/server/profile.model";
import { getFinderQuizDefinition, saveFinderQuizDefinition, studentFinderQuizDefinition } from "@/features/university-finder/server/finder-quiz";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-17T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];

const FULL = {
  qualification: "fsc_alevels",
  result: "  78%  ",
  interests: ["computers_tech", "business"],
  budgetBand: "30_60_lakh",
  scholarshipNeed: "nice_to_have",
  englishTest: "not_yet",
  anyCountry: false,
  countries: ["gb", "CA"],
  priorities: ["lowest_cost", "placement_year"],
  preferredStart: "2027-09",
};

describe("Find my right fit: quiz answers on the profile (Phase 1, step 1)", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2026-12-17T09:00:00Z");
    await Promise.all(["profiles", "bookings", "rate_limits"].map((name) => mongoose.connection.collection(name).deleteMany({})));
  });

  it("an old profile without answers still loads, and says the quiz isn't done", async () => {
    const student = await makeUser("student");
    await ProfileModel.collection.insertOne({ _id: student.id as never, language: "en", academic: { targetCountries: [], majors: [] }, createdAt: new Date(), updatedAt: new Date() });
    expect(expectOk(await runAs(getFinderQuizDefinition, {}, student, deps))).toEqual({ quiz: null });
    // No profile at all also works.
    expect(expectOk(await runAs(getFinderQuizDefinition, {}, await makeUser("student"), deps))).toEqual({ quiz: null });
  });

  it("saves part-way answers without marking the quiz done, then finishes it with the app clock's date", async () => {
    const student = await makeUser("student");
    const partial = expectOk(await runAs(saveFinderQuizDefinition, { answers: { qualification: "matric_olevels" } }, student, deps));
    expect(partial.quiz).toMatchObject({ qualification: "matric_olevels", interests: [], completedAt: null });

    const done = expectOk(await runAs(saveFinderQuizDefinition, { answers: FULL, complete: true }, student, deps));
    expect(done.quiz).toEqual({ ...FULL, result: "78%", countries: ["GB", "CA"], completedAt: "2026-12-17T09:00:00.000Z" });
    expect(expectOk(await runAs(getFinderQuizDefinition, {}, student, deps)).quiz).toEqual(done.quiz);
  });

  it("editing later updates the answers and keeps the first completed date", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(saveFinderQuizDefinition, { answers: FULL, complete: true }, student, deps));
    time.set("2026-12-20T09:00:00Z");
    const edited = expectOk(await runAs(saveFinderQuizDefinition, { answers: { ...FULL, budgetBand: "dont_know", anyCountry: true, countries: [] }, complete: true }, student, deps));
    expect(edited.quiz).toMatchObject({ budgetBand: "dont_know", anyCountry: true, countries: [], completedAt: "2026-12-17T09:00:00.000Z" });
    const stored = await ProfileModel.findById(student.id).lean();
    expect(stored?.finderQuiz?.updatedAt.toISOString()).toBe("2026-12-20T09:00:00.000Z");
  });

  it("finishing needs every required answer; mixed or unknown choices are refused", async () => {
    const student = await makeUser("student");
    const missing = await runAs(saveFinderQuizDefinition, { answers: { qualification: "bachelors" }, complete: true }, student, deps);
    expect(missing).toMatchObject({ ok: false, code: "VALIDATION_FAILED" });
    // Each required answer on its own is enough to refuse finishing.
    for (const field of ["qualification", "interests", "budgetBand", "scholarshipNeed", "englishTest", "countries", "preferredStart"] as const) {
      const answers = { ...FULL, [field]: field === "interests" || field === "countries" ? [] : null };
      expect((await runAs(saveFinderQuizDefinition, { answers, complete: true }, student, deps)).ok, field).toBe(false);
    }

    for (const answers of [
      { ...FULL, priorities: ["lowest_cost", "big_city", "start_soon"] },
      { ...FULL, anyCountry: true },
      { ...FULL, countries: ["ZZ"] },
      { ...FULL, interests: ["not_sure", "business"] },
      { ...FULL, budgetBand: "1_crore_plus" },
      { ...FULL, result: "x".repeat(61) },
    ]) {
      expect((await runAs(saveFinderQuizDefinition, { answers, complete: true }, student, deps)).ok, JSON.stringify(answers)).toBe(false);
    }
    expect(await ProfileModel.exists({ _id: student.id, finderQuiz: { $exists: true } })).toBeNull();
  });

  it("staff and the student's assigned mentor can see the answers; other students and mentors can't", async () => {
    const student = await makeUser("student");
    expectOk(await runAs(saveFinderQuizDefinition, { answers: FULL, complete: true }, student, deps));
    const admin = await makeUser("admin");
    expect(expectOk(await runAs(studentFinderQuizDefinition, { studentId: student.id }, admin, deps)).quiz).toMatchObject({ qualification: "fsc_alevels" });

    const mentor = await makeUser("mentor");
    expect((await runAs(studentFinderQuizDefinition, { studentId: student.id }, mentor, deps)).ok).toBe(false);
    await BookingModel.collection.insertOne({ _id: crypto.randomUUID() as never, mentorId: mentor.id, studentId: student.id, status: "completed" });
    expect(expectOk(await runAs(studentFinderQuizDefinition, { studentId: student.id }, mentor, deps)).quiz).toMatchObject({ budgetBand: "30_60_lakh" });

    expect((await runAs(studentFinderQuizDefinition, { studentId: student.id }, await makeUser("student"), deps)).ok).toBe(false);
    expect((await runAs(studentFinderQuizDefinition, { studentId: student.id }, null, deps)).ok).toBe(false);
  });
});
