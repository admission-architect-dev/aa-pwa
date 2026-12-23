import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { addTestScoreDefinition, getOwnProfile } from "@/features/profiles/server/profile";
import { answersFrom, EMPTY_ANSWERS, openingStep, rememberStep, savedIelts, saveThenLeave, takeRememberedStep } from "@/features/university-finder/quiz-flow";
import { getFinderQuizDefinition, saveFinderQuizDefinition } from "@/features/university-finder/server/finder-quiz";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-23T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];

describe("Find my right fit: leaving the quiz to update IELTS on the profile", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    await Promise.all(["profiles", "test_scores", "rate_limits"].map((name) => mongoose.connection.collection(name).deleteMany({})));
  });

  it("has already saved the answers, and carries on at the same question with the new score", async () => {
    const student = await makeUser("student");
    const values = new Map<string, string>();
    const store = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), removeItem: (key: string) => void values.delete(key) };
    const answers = { ...EMPTY_ANSWERS, qualification: "fsc_alevels" as const, result: "78%", interests: ["business" as const], budgetBand: "dont_know" as const, scholarshipNeed: "no" as const, englishTest: "have_score" as const };

    await saveThenLeave({
      save: async () => (await runAs(saveFinderQuizDefinition, { answers, complete: false }, student, deps)).ok,
      remember: () => rememberStep(store, "english"),
      leave: () => undefined,
    });
    expectOk(await runAs(addTestScoreDefinition, { exam: "IELTS", component: "overall", score: 7, takenOn: "2026-11-01" }, student, deps));

    const { quiz } = expectOk(await runAs(getFinderQuizDefinition, {}, student, deps));
    expect(answersFrom(quiz)).toEqual(answers);
    expect(quiz?.completedAt).toBeNull();
    expect(openingStep(quiz, takeRememberedStep(store))).toBe("english");
    expect(savedIelts((await getOwnProfile(student)).testScores)).toBe(7);
  });
});
