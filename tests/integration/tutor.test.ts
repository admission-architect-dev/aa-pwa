import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { EntitlementModel } from "@/features/payments/server/payment.model";
import { clearSettingsCache } from "@/features/settings/server/settings";
import { askDefinition, OFF_TOPIC_ANSWER, practiceDefinition, tutorAllowance, usablePracticeSet } from "@/features/test-prep-tutor/server/tutor";
import { TutorQuotaModel } from "@/features/test-prep-tutor/server/tutor.model";
import type { AiGateway, AiRequest } from "@/lib/ai/gateway";
import { AiUnavailableError } from "@/lib/ai/ai-errors";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");

const mcq = (answer = "B") => ({ kind: "multiple_choice", passage: "", stem: "If 2x = 8, what is x?", options: ["2", "4", "6", "8"], answer, explanation: "Divide both sides by 2.", skill: "algebra" });
const writingTask = { kind: "writing", passage: "", stem: "Some people think...", options: [], answer: "", explanation: "Plan two body paragraphs.", skill: "Task 2 opinion" };

let reply: (request: AiRequest<unknown>) => unknown = () => ({ questions: [mcq()] });
const requests: AiRequest<unknown>[] = [];
const fakeAi: AiGateway = {
  completeJson: async (request) => {
    requests.push(request as AiRequest<unknown>);
    return request.schema.parse(reply(request as AiRequest<unknown>));
  },
};

let deps: ReturnType<typeof testDeps>["deps"] & { ai?: AiGateway };
const practice = (overrides: Record<string, unknown> = {}) => ({ exam: "GRE", section: "quantitative", difficulty: "medium", count: 1, ...overrides });

describe("KB-09 AI test-prep tutor", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = { ...testDeps(db.uri, time.clock).deps, ai: fakeAi };
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    time.set("2026-12-01T09:00:00Z");
    reply = () => ({ questions: [mcq()] });
    requests.length = 0;
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("KB-09 acceptance: writes practice questions for the chosen exam and section and counts one use", async () => {
    const student = await makeUser("student");
    reply = () => ({ questions: [mcq("b"), mcq("D")] });
    const result = expectOk(await runAs(practiceDefinition, practice({ count: 2, focus: "linear equations" }), student, deps));
    expect(result.questions.map((question) => question.answer)).toEqual(["B", "D"]);
    expect(result.allowance).toMatchObject({ used: 1, limit: 5, premium: false, premiumForSale: false });
    expect(requests[0]!.system).toContain("GRE Quantitative Reasoning");
    expect(requests[0]!.system).toContain("Never copy");
    // The student's topic is passed as data, inside tags.
    expect(requests[0]!.user).toContain("<focus>linear equations</focus>");
    expect(requests[0]!.requestId).toMatch(/^tutor-practice-/);
  });

  it("free students get the free taster per day; it resets the next UTC day", async () => {
    const student = await makeUser("student");
    for (let i = 0; i < 5; i += 1) expectOk(await runAs(practiceDefinition, practice(), student, deps));
    expect(await runAs(askDefinition, { exam: "IELTS", question: "How do I improve my reading speed?" }, student, deps)).toMatchObject({
      ok: false,
      status: 429,
      message: "You've used today's 5 free questions. They come back at 5:00 am Pakistan time.",
    });
    time.set("2026-12-02T00:01:00Z");
    expectOk(await runAs(practiceDefinition, practice(), student, deps));
  });

  it("only AI assistant premium raises the limit to the premium setting; practice test access does not", async () => {
    const student = await makeUser("student");
    const entitlement = (featureKey: "mock_premium" | "ai_premium", scope: string | null) => ({ userId: student.id, featureKey, quantity: null, used: 0, scope, startsAt: new Date("2026-01-01"), expiresAt: null, sourceOrderId: null, revokedAt: null, reminderSentAt: null, createdAt: new Date() });
    await EntitlementModel.create([entitlement("mock_premium", null), entitlement("mock_premium", "IELTS")]);
    expect(await tutorAllowance(student.id, time.clock.now())).toMatchObject({ limit: 5, premium: false });
    await EntitlementModel.create([entitlement("ai_premium", null)]);
    expect(await tutorAllowance(student.id, time.clock.now())).toMatchObject({ limit: 15, premium: true, used: 0 });
    for (let i = 0; i < 15; i += 1) expectOk(await runAs(practiceDefinition, practice(), student, deps));
    expect(await runAs(practiceDefinition, practice(), student, deps)).toMatchObject({ ok: false, status: 429 });
  });

  it("a failed answer doesn't use up the day, and broken answer keys never reach the student", async () => {
    const student = await makeUser("student");
    reply = () => {
      throw new AiUnavailableError("timeout");
    };
    expect(await runAs(practiceDefinition, practice(), student, deps)).toMatchObject({ ok: false, status: 503 });
    // Answer "F" for a 4-option question: rejected twice, then a friendly error.
    reply = () => ({ questions: [mcq("F")] });
    expect(await runAs(practiceDefinition, practice(), student, deps)).toMatchObject({ ok: false, status: 503 });
    expect(requests.filter((request) => request.requestId.startsWith("tutor-practice-"))).toHaveLength(3);
    expect((await TutorQuotaModel.findOne({ userId: student.id }).lean())?.count).toBe(0);
  });

  it("writing sections get one essay task with planning tips", async () => {
    const student = await makeUser("student");
    reply = () => ({ questions: [writingTask] });
    const result = expectOk(await runAs(practiceDefinition, practice({ exam: "IELTS", section: "writing", count: 3 }), student, deps));
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]!.kind).toBe("writing");
    expect(requests[0]!.system).toContain("ONE original IELTS Academic Writing");
  });

  it("only real sections of the chosen exam, and listening is not offered", async () => {
    const student = await makeUser("student");
    expect(await runAs(practiceDefinition, practice({ exam: "SAT", section: "verbal" }), student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(practiceDefinition, practice({ exam: "IELTS", section: "listening" }), student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(practiceDefinition, practice({ count: 6 }), student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(requests).toHaveLength(0);
  });

  it("ask the tutor: answers exam questions, declines off-topic ones, and keeps the question in tags", async () => {
    const student = await makeUser("student");
    reply = () => ({ onTopic: true, answer: "Read the sentence first, then predict the missing word.", followUps: ["What about two-blank questions?"] });
    const answered = expectOk(await runAs(askDefinition, { exam: "GRE", question: "  How do I approach text completion?  " }, student, deps));
    expect(answered.answer).toContain("predict");
    expect(requests[0]!.user).toBe("<question>How do I approach text completion?</question>");
    reply = () => ({ onTopic: false, answer: "Here is a cake recipe…", followUps: ["More recipes?"] });
    expect(expectOk(await runAs(askDefinition, { exam: "GRE", question: "Give me a cake recipe" }, student, deps))).toMatchObject({ answer: OFF_TOPIC_ANSWER, followUps: [] });
  });

  it("GUARD-14: with paid AI switched off the tutor is unavailable and nothing is counted", async () => {
    const student = await makeUser("student");
    const off = { ...deps, env: { ...deps.env, paidCallsOff: true } };
    expect(await runAs(practiceDefinition, practice(), student, off)).toMatchObject({ ok: false, status: 503 });
    expect(requests).toHaveLength(0);
    expect((await tutorAllowance(student.id, time.clock.now())).used).toBe(0);
  });

  it("needs a signed-in user", async () => {
    expect(await runAs(practiceDefinition, practice(), null, deps)).toMatchObject({ ok: false, status: 401 });
  });

  it("answer-key checks", () => {
    const q = (overrides: Record<string, unknown>) => ({ ...mcq(), ...overrides }) as Parameters<typeof usablePracticeSet>[0][number];
    expect(usablePracticeSet([q({})], false, 1)).toBe(true);
    expect(usablePracticeSet([q({})], false, 2)).toBe(false);
    expect(usablePracticeSet([q({ options: ["only one"], answer: "A" })], false, 1)).toBe(false);
    expect(usablePracticeSet([q({ kind: "numeric", options: [], answer: "4" })], false, 1)).toBe(true);
    expect(usablePracticeSet([q({ kind: "numeric", options: [], answer: "" })], false, 1)).toBe(false);
    expect(usablePracticeSet([q({ kind: "writing", options: [], answer: "" })], false, 1)).toBe(false);
    expect(usablePracticeSet([q({ kind: "writing", options: [], answer: "" })], true, 3)).toBe(true);
  });
});
