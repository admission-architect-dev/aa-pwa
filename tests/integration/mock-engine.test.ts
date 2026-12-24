import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getCandidateView, audioEventDefinition, mediaDefinition, recordIntegrityDefinition, saveAnswerDefinition, finishSectionDefinition, startAttemptDefinition } from "@/features/mock-engine/server/attempts";
import { copyrightReport, createFormDefinition, saveQuestionDefinition, setFormStatusDefinition, setScaleDefinition, transitionQuestionDefinition } from "@/features/mock-engine/server/authoring";
import { runMockEngineJob } from "@/features/mock-engine/server/engine-jobs";
import { EssayGradeModel, ExamAttemptModel, QuestionModel } from "@/features/mock-engine/server/engine.model";
import { getResult, getStats, listFlaggedAttempts, reviewEssayDefinition } from "@/features/mock-engine/server/grading";
import { EntitlementModel } from "@/features/payments/server/payment.model";
import type { AiGateway } from "@/lib/ai/gateway";
import type { SessionUser } from "@/lib/auth/session";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"] & { ai?: AiGateway };
let aiMode: "good" | "bad" = "good";
let admin: SessionUser;
let editor: SessionUser;
let seq = 0;

const fakeAi: AiGateway = {
  completeJson: async (request) => {
    if (aiMode === "bad") return request.schema.parse({ criteria: [{ name: "Task Response", score: 12, feedback: "x" }] });
    const criteria = ["Task Response", "Coherence and Cohesion", "Lexical Resource", "Grammatical Range and Accuracy"].map((name) => ({ name, score: 7, feedback: "Clear and well organised." }));
    return request.schema.parse({ criteria });
  },
};

const baseQuestion = { options: [] as string[], prompts: [] as string[], tolerance: 0, marks: 1, partialCredit: false, explanation: "Because.", skillTags: ["inference"], difficulty: 3, stimulusId: null, minWords: null, rubric: null, origin: "in_house", originNote: "" };

async function liveQuestion(fields: Record<string, unknown>): Promise<{ id: string; questionKey: string }> {
  const saved = expectOk(await runAs(saveQuestionDefinition, { ...baseQuestion, ...fields }, editor, deps));
  expectOk(await runAs(transitionQuestionDefinition, { questionId: saved.id, to: "in_review" }, editor, deps));
  expectOk(await runAs(transitionQuestionDefinition, { questionId: saved.id, to: "live" }, admin, deps));
  return { id: saved.id, questionKey: saved.questionKey };
}

async function readingQuestions(count: number, prefix = "R") {
  const keys: string[] = [];
  for (let i = 0; i < count; i += 1) keys.push((await liveQuestion({ exam: "IELTS", section: "reading", type: "gap_fill", stem: `${prefix} question ${i}`, answer: [`answer${i}`] })).questionKey);
  return keys;
}

async function form(fields: Record<string, unknown>): Promise<string> {
  const { id } = expectOk(await runAs(createFormDefinition, { description: "", free: false, mode: "full", exam: "IELTS", ...fields }, admin, deps));
  expectOk(await runAs(setFormStatusDefinition, { formId: id, status: "live" }, admin, deps));
  return id;
}

const section = (key: string, questionKeys: string[], extra: Record<string, unknown> = {}) => ({ key, title: key, minutes: 20, questionKeys, hardQuestionKeys: [], routeFrom: null, thresholdPercent: 60, poolCount: 0, ...extra });

async function save(user: SessionUser, attemptId: string, questionId: string, value: string | string[]) {
  seq += 1;
  return runAs(saveAnswerDefinition, { attemptId, questionId, value, seq }, user, deps);
}

async function premium(user: SessionUser) {
  await EntitlementModel.create([{ userId: user.id, featureKey: "mock_premium", quantity: null, used: 0, scope: null, startsAt: new Date("2026-01-01"), expiresAt: null, sourceOrderId: null, revokedAt: null, reminderSentAt: null, createdAt: new Date() }]);
}

describe("MOCK engine", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = { ...testDeps(db.uri, time.clock).deps, ai: fakeAi };
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    aiMode = "good";
    time.set("2026-12-01T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
    admin = await makeUser("admin");
    editor = await makeUser("content_editor");
  });

  it("MOCK-01 acceptance: only an Admin publishes; editing a live item makes version 2 and old results keep version 1", async () => {
    const draft = expectOk(await runAs(saveQuestionDefinition, { ...baseQuestion, exam: "IELTS", section: "reading", type: "gap_fill", stem: "Capital of France?", answer: ["Paris"] }, editor, deps));
    expectOk(await runAs(transitionQuestionDefinition, { questionId: draft.id, to: "in_review" }, editor, deps));
    expect(await runAs(transitionQuestionDefinition, { questionId: draft.id, to: "live" }, editor, deps)).toMatchObject({ ok: false, status: 403 });
    expectOk(await runAs(transitionQuestionDefinition, { questionId: draft.id, to: "live" }, admin, deps));

    const formId = await form({ formKey: "ielts-r-1", title: "Reading 1", free: true, sections: [section("reading", [draft.questionKey])] });
    const student = await makeUser("student");
    const { attemptId } = expectOk(await runAs(startAttemptDefinition, { formId }, student, deps));
    expectOk(await save(student, attemptId, draft.id, "paris"));
    expectOk(await runAs(finishSectionDefinition, { attemptId }, student, deps));
    expect((await getResult(student, attemptId))?.questions[0]).toMatchObject({ marks: 1, correctAnswer: "Paris" });

    const v2 = expectOk(await runAs(saveQuestionDefinition, { ...baseQuestion, questionKey: draft.questionKey, exam: "IELTS", section: "reading", type: "gap_fill", stem: "Capital of Italy?", answer: ["Rome"] }, editor, deps));
    expect(v2.version).toBe(2);
    expectOk(await runAs(transitionQuestionDefinition, { questionId: v2.id, to: "in_review" }, editor, deps));
    expectOk(await runAs(transitionQuestionDefinition, { questionId: v2.id, to: "live" }, admin, deps));
    expect((await QuestionModel.findById(draft.id).lean())?.status).toBe("retired");
    const old = await getResult(student, attemptId);
    expect(old?.questions[0]).toMatchObject({ stem: "Capital of France?", marks: 1 });
  });

  it("MOCK-02 acceptance: nothing the candidate receives contains answers, explanations, difficulty or tags", async () => {
    const keys = await readingQuestions(3);
    const formId = await form({ formKey: "ielts-r-2", title: "Reading 2", free: true, sections: [section("reading", keys)] });
    const student = await makeUser("student");
    const { attemptId } = expectOk(await runAs(startAttemptDefinition, { formId }, student, deps));
    const view = JSON.stringify(await getCandidateView(student, attemptId, deps));
    for (const forbidden of ["answer0", "explanation", "Because.", "difficulty", "skillTags", "inference", "accepted"]) expect(view).not.toContain(forbidden);
    const firstQuestion = (await getCandidateView(student, attemptId, deps)).current!.questions[0]!;
    const saved = JSON.stringify(expectOk(await save(student, attemptId, firstQuestion.id, "x")));
    expect(saved).not.toContain("answer0");
  });

  it("MOCK-03/04 acceptance: the server deadline rules; late saves are 409; stale saves don't overwrite; resume restores answers", async () => {
    const keys = await readingQuestions(2);
    const formId = await form({ formKey: "ielts-r-3", title: "Reading 3", free: true, sections: [section("reading", keys, { minutes: 10 })] });
    const student = await makeUser("student");
    const { attemptId } = expectOk(await runAs(startAttemptDefinition, { formId }, student, deps));
    const view = await getCandidateView(student, attemptId, deps);
    const q = view.current!.questions[0]!.id;
    expect(view.current!.deadlineAt).toBe("2026-12-01T09:10:00.000Z");

    expectOk(await runAs(saveAnswerDefinition, { attemptId, questionId: q, value: "newer", seq: 10 }, student, deps));
    const stale = expectOk(await runAs(saveAnswerDefinition, { attemptId, questionId: q, value: "older", seq: 5 }, student, deps));
    expect(stale.seq).toBe(10);
    // Reopening ("closing the tab and coming back"): answers and deadline are restored.
    const resumed = await getCandidateView(student, attemptId, deps);
    expect(resumed.current!.answers[q]).toEqual({ value: "newer", seq: 10 });
    expect(resumed.current!.deadlineAt).toBe(view.current!.deadlineAt);
    // Starting again returns the same attempt.
    expect(expectOk(await runAs(startAttemptDefinition, { formId }, student, deps)).attemptId).toBe(attemptId);

    time.set("2026-12-01T09:10:04Z");
    expectOk(await runAs(saveAnswerDefinition, { attemptId, questionId: q, value: "in grace", seq: 11 }, student, deps));
    time.set("2026-12-01T09:10:10Z");
    expect(await runAs(saveAnswerDefinition, { attemptId, questionId: q, value: "too late", seq: 12 }, student, deps)).toMatchObject({ ok: false, status: 409, code: "SECTION_CLOSED" });
    expect((await ExamAttemptModel.findById(attemptId).lean())?.status).toBe("completed");
  });

  it("MOCK-06 acceptance: raw 30 converts with the active table; a new table doesn't change old results", async () => {
    const keys = await readingQuestions(40);
    expectOk(await runAs(setScaleDefinition, { exam: "IELTS", section: "reading", rows: [{ minRaw: 39, score: 9 }, { minRaw: 30, score: 7 }, { minRaw: 0, score: 4 }], sourceNote: "Published practice conversion v1" }, admin, deps));
    const formId = await form({ formKey: "ielts-r-40", title: "Reading full", sections: [section("reading", keys, { minutes: 60 })] });
    const student = await makeUser("student");
    await premium(student);
    const { attemptId } = expectOk(await runAs(startAttemptDefinition, { formId }, student, deps));
    const view = await getCandidateView(student, attemptId, deps);
    for (const [index, question] of view.current!.questions.entries()) if (index < 30) expectOk(await save(student, attemptId, question.id, `answer${question.stem.split(" ").pop()}`));
    expectOk(await runAs(finishSectionDefinition, { attemptId }, student, deps));
    expect((await getResult(student, attemptId))?.sections[0]).toMatchObject({ raw: 30, scaled: 7 });
    expectOk(await runAs(setScaleDefinition, { exam: "IELTS", section: "reading", rows: [{ minRaw: 30, score: 6.5 }, { minRaw: 0, score: 4 }], sourceNote: "Revised table v2" }, admin, deps));
    expect((await getResult(student, attemptId))?.sections[0]).toMatchObject({ scaled: 7 });
    expect((await ExamAttemptModel.findById(attemptId).lean())?.result?.sections[0]?.scaleVersion).toBe(1);
  });

  it("MOCK-07 acceptance: AI grades essays within the rubric; malformed output never reaches the student and goes to a human after 3 tries", async () => {
    const essay = await liveQuestion({ exam: "IELTS", section: "writing", type: "essay", stem: "Some people think…", answer: [], minWords: 250, rubric: "ielts_task2" });
    const formId = await form({ formKey: "ielts-w-1", title: "Writing", free: true, sections: [section("writing", [essay.questionKey])] });

    const good = await makeUser("student");
    const first = expectOk(await runAs(startAttemptDefinition, { formId }, good, deps)).attemptId;
    expectOk(await save(good, first, essay.id, Array.from({ length: 260 }, () => "word").join(" ")));
    expectOk(await runAs(finishSectionDefinition, { attemptId: first }, good, deps));
    expect((await ExamAttemptModel.findById(first).lean())?.status).toBe("grading");
    await runMockEngineJob(deps);
    const result = await getResult(good, first);
    expect(result?.status).toBe("completed");
    expect(result?.essays[0]).toMatchObject({ status: "graded", score: 7 });
    expect(result?.sections[0]?.scaled).toBe(7);

    // Under-length: Task Response loses a band.
    const short = await makeUser("student");
    const shortAttempt = expectOk(await runAs(startAttemptDefinition, { formId }, short, deps)).attemptId;
    expectOk(await save(short, shortAttempt, essay.id, "Too short an essay."));
    expectOk(await runAs(finishSectionDefinition, { attemptId: shortAttempt }, short, deps));
    await runMockEngineJob(deps);
    expect((await getResult(short, shortAttempt))?.essays[0]?.criteria.find((criterion) => criterion.name === "Task Response")?.score).toBe(6);

    aiMode = "bad";
    const unlucky = await makeUser("student");
    const third = expectOk(await runAs(startAttemptDefinition, { formId }, unlucky, deps)).attemptId;
    expectOk(await save(unlucky, third, essay.id, "An essay the AI can't grade properly."));
    expectOk(await runAs(finishSectionDefinition, { attemptId: third }, unlucky, deps));
    for (let i = 0; i < 3; i += 1) await runMockEngineJob(deps);
    const grade = await EssayGradeModel.findOne({ attemptId: third }).lean();
    expect(grade).toMatchObject({ status: "needs_review", tries: 3, score: null });
    expect((await getResult(unlucky, third))?.essays[0]).toMatchObject({ score: null, criteria: [] });

    const reviewer = await makeUser("admin");
    expect(await runAs(reviewEssayDefinition, { gradeId: grade!._id, criteria: [{ name: "Task Response", score: 5, feedback: "ok" }] }, reviewer, deps)).toMatchObject({ ok: false });
    const criteria = ["Task Response", "Coherence and Cohesion", "Lexical Resource", "Grammatical Range and Accuracy"].map((name) => ({ name, score: 6, feedback: "Reviewed by an examiner." }));
    expect(await runAs(reviewEssayDefinition, { gradeId: grade!._id, criteria }, unlucky, deps)).toMatchObject({ ok: false, status: 403 });
    expect(expectOk(await runAs(reviewEssayDefinition, { gradeId: grade!._id, criteria }, reviewer, deps)).score).toBe(6); // 6,6,6 and Task Response 6−1 (too short): average 5.75 rounds to 6
    expect((await getResult(unlucky, third))?.status).toBe("completed");
  });

  it("MOCK-08 acceptance: parallel starts at the free limit create one attempt; premium needs an entitlement", async () => {
    const keys = await readingQuestions(2);
    const freeForm = await form({ formKey: "free-1", title: "Free", free: true, sections: [section("reading", keys)] });
    const student = await makeUser("student");
    const starts = await Promise.all(Array.from({ length: 10 }, () => runAs(startAttemptDefinition, { formId: freeForm }, student, deps)));
    const ids = new Set(starts.filter((start) => start.ok).map((start) => (start.ok ? start.data.attemptId : "")));
    expect(ids.size).toBe(1);
    expect(await ExamAttemptModel.countDocuments({ userId: student.id })).toBe(1);
    const [attemptId] = [...ids];
    expectOk(await runAs(finishSectionDefinition, { attemptId: attemptId! }, student, deps));
    expect(await runAs(startAttemptDefinition, { formId: freeForm }, student, deps)).toMatchObject({ ok: false, status: 422 });

    const paidForm = await form({ formKey: "paid-1", title: "Paid", sections: [section("reading", keys)] });
    expect(await runAs(startAttemptDefinition, { formId: paidForm }, student, deps)).toMatchObject({ ok: false, status: 402 });
  });

  it("MOCK-09 acceptance: a paste into an essay appears on the attempt for staff", async () => {
    const essay = await liveQuestion({ exam: "IELTS", section: "writing", type: "essay", stem: "Discuss.", answer: [], minWords: 250, rubric: "ielts_task2" });
    const formId = await form({ formKey: "ielts-w-2", title: "Writing 2", free: true, sections: [section("writing", [essay.questionKey])] });
    const student = await makeUser("student");
    const { attemptId } = expectOk(await runAs(startAttemptDefinition, { formId }, student, deps));
    expectOk(await runAs(recordIntegrityDefinition, { attemptId, type: "paste", detail: "412 characters" }, student, deps));
    const flagged = await listFlaggedAttempts();
    expect(flagged.find((attempt) => attempt.id === attemptId)?.flags[0]).toMatchObject({ type: "paste", detail: "412 characters" });
  });

  it("MOCK-10 acceptance: looping practice starts is throttled", async () => {
    await readingQuestions(4);
    const practice = await form({ formKey: "practice-r", title: "Reading practice", mode: "practice", free: false, sections: [section("reading", [], { poolCount: 4 })] });
    const student = await makeUser("student");
    await premium(student);
    let refused = 0;
    for (let i = 0; i < 6; i += 1) {
      const started = await runAs(startAttemptDefinition, { formId: practice }, student, deps);
      if (!started.ok) {
        refused += 1;
        continue;
      }
      await runAs(finishSectionDefinition, { attemptId: started.data.attemptId }, student, deps);
    }
    // 4 questions, each at most 3 times a day: the 4th set onwards has nothing left to draw.
    expect(refused).toBeGreaterThanOrEqual(3);
  });

  it("MOCK-11 acceptance: three attempts give three trend points and the right skill accuracy", async () => {
    const keys = await readingQuestions(2);
    const formId = await form({ formKey: "trend", title: "Trend", sections: [section("reading", keys)] });
    const student = await makeUser("student");
    await premium(student);
    for (let i = 0; i < 3; i += 1) {
      const { attemptId } = expectOk(await runAs(startAttemptDefinition, { formId }, student, deps));
      const view = await getCandidateView(student, attemptId, deps);
      expectOk(await save(student, attemptId, view.current!.questions[0]!.id, "answer0"));
      expectOk(await runAs(finishSectionDefinition, { attemptId }, student, deps));
      time.advanceMinutes(60);
    }
    const stats = await getStats(student);
    expect(stats.attempts).toHaveLength(3);
    expect(stats.skills.find((skill) => skill.tag === "inference")).toEqual({ tag: "inference", correct: 3, total: 6 });
  });

  it("MOCK-12 acceptance: a strong first section routes to the harder second section", async () => {
    const verbal = [];
    for (let i = 0; i < 2; i += 1) verbal.push((await liveQuestion({ exam: "GRE", section: "verbal", type: "single_choice", stem: `Verbal ${i}`, options: ["A", "B"], answer: ["A"] })).questionKey);
    const easy = (await liveQuestion({ exam: "GRE", section: "quantitative", type: "numeric", stem: "1+1", answer: ["2"] })).questionKey;
    const hard = (await liveQuestion({ exam: "GRE", section: "quantitative", type: "numeric", stem: "17*23", answer: ["391"] })).questionKey;
    const formId = await form({
      formKey: "gre-adaptive",
      exam: "GRE",
      title: "GRE adaptive",
      free: true,
      sections: [section("verbal", verbal), section("quantitative", [easy], { hardQuestionKeys: [hard], routeFrom: "verbal", thresholdPercent: 60 })],
    });
    const strong = await makeUser("student");
    const { attemptId } = expectOk(await runAs(startAttemptDefinition, { formId }, strong, deps));
    for (const question of (await getCandidateView(strong, attemptId, deps)).current!.questions) expectOk(await save(strong, attemptId, question.id, "A"));
    expectOk(await runAs(finishSectionDefinition, { attemptId }, strong, deps));
    expect((await getCandidateView(strong, attemptId, deps)).current?.questions[0]?.stem).toBe("17*23");

    const weak = await makeUser("student");
    const weakAttempt = expectOk(await runAs(startAttemptDefinition, { formId }, weak, deps)).attemptId;
    expectOk(await runAs(finishSectionDefinition, { attemptId: weakAttempt }, weak, deps));
    expect((await getCandidateView(weak, weakAttempt, deps)).current?.questions[0]?.stem).toBe("1+1");
  });

  it("MOCK-14: the report counts items by origin and lists licensed items without a note", async () => {
    await liveQuestion({ exam: "IELTS", section: "reading", type: "gap_fill", stem: "Licensed one", answer: ["x"], origin: "licensed", originNote: "" });
    await liveQuestion({ exam: "IELTS", section: "reading", type: "gap_fill", stem: "Ours", answer: ["x"] });
    const report = await copyrightReport();
    expect(report.byOrigin).toEqual({ licensed: 1, in_house: 1 });
    expect(report.licensedWithoutNote).toHaveLength(1);
  });

  it("a recording plays once in a full test, counts only when it starts, carries on after a refresh, and is only for the attempt's owner", async () => {
    const stimulus = await mongoose.connection.collection("stimuli").insertOne({ _id: crypto.randomUUID() as never, exam: "IELTS", title: "Track 1", kind: "audio", text: "", audioFileId: null, origin: "in_house", createdBy: "x", createdAt: new Date(), updatedAt: new Date() });
    const { putFile } = await import("@/lib/storage/file-store");
    const fileId = await putFile(new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3, 4, 5, 6, 7, 8, 9]), { ownerId: "mock-bank", kind: "mock-audio", contentType: "audio/mpeg" });
    await mongoose.connection.collection("stimuli").updateOne({ _id: stimulus.insertedId }, { $set: { audioFileId: fileId } });
    const listening = await liveQuestion({ exam: "IELTS", section: "listening", type: "gap_fill", stem: "Listen", answer: ["x"], stimulusId: String(stimulus.insertedId) });
    const formId = await form({ formKey: "listen", title: "Listening", sections: [section("listening", [listening.questionKey])] });
    const student = await makeUser("student");
    await premium(student);
    const { attemptId } = expectOk(await runAs(startAttemptDefinition, { formId }, student, deps));
    const track = { attemptId, stimulusId: String(stimulus.insertedId) };
    const ask = (play: string, user = student) => runAs(mediaDefinition, { ...track, play }, user, deps);
    const tell = async (play: string, event: "playing" | "ended", position: number, user = student) => expectOk(await runAs(audioEventDefinition, { ...track, play, event, position }, user, deps));
    const state = async () => (await getCandidateView(student, attemptId, deps)).current?.stimuli[0]?.audio;
    const stranger = await makeUser("student");
    const press = () => crypto.randomUUID();

    expect(await ask(press(), stranger)).toMatchObject({ ok: false, status: 404 });
    // Four tries that never start don't count as played. One press can ask for the file in pieces, even at once.
    for (let i = 0; i < 4; i += 1) expectOk(await ask(press()));
    expect(await state()).toEqual({ state: "ready", position: 0 });
    const first = press();
    for (const result of await Promise.all([ask(first), ask(first), ask(first)])) expectOk(result);
    expect(await ask(press())).toMatchObject({ ok: false, status: 403 });

    // It starts. Nobody else, and no made-up press, can change it; the place only moves forward.
    await tell(first, "playing", 0);
    await tell(first, "playing", 42);
    await tell(first, "playing", 10);
    await tell(first, "ended", 400, stranger);
    await tell(press(), "ended", 400);
    expect(await state()).toEqual({ state: "started", position: 42 });

    // After a refresh it can carry on with a new press, but not for ever.
    for (let i = 0; i < 4; i += 1) expectOk(await ask(press()));
    expect(await ask(press())).toMatchObject({ ok: false, status: 403 });
    await tell(first, "ended", 60);
    expect(await state()).toEqual({ state: "played", position: 60 });
    expect(await ask(first)).toMatchObject({ ok: false, status: 403 });
  });
});
