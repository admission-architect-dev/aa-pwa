import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { finishSectionDefinition, getCandidateView, listCatalogue, replayDefinition, saveAnswerDefinition, saveAnswersBatchDefinition, startAttemptDefinition } from "@/features/mock-engine/server/attempts";
import { createFormDefinition, listQuestionsForAuthors, setFormStatusDefinition, setScaleDefinition, transitionQuestionDefinition } from "@/features/mock-engine/server/authoring";
import { runMockEngineJob } from "@/features/mock-engine/server/engine-jobs";
import { ExamAttemptModel, QuestionModel, StimulusModel, TestFormModel } from "@/features/mock-engine/server/engine.model";
import { getResult, getStats } from "@/features/mock-engine/server/grading";
import { getPracticeTestPage, getPracticeTestPreview, previewPracticeAudioDefinition, setPracticeTestCheckDefinition, uploadPracticeAudioDefinition, uploadPracticeTestDefinition } from "@/features/mock-engine/server/practice-tests";
import { clearSettingsCache } from "@/features/settings/server/settings";
import { CRITERIA, getOwnSpeaking, runSpeakingJob, startSpeakingDefinition, submitSpeakingDefinition, uploadAnswerDefinition } from "@/features/speaking-ai/server/speaking";
import type { AiGateway } from "@/lib/ai/gateway";
import type { SpeechService } from "@/lib/ai/speech";
import type { SessionUser } from "@/lib/auth/session";

import { fakeAnswer, fakeExam, fakeIeltsWithListening, fakePracticeTest } from "../fixtures/practice-test";
import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-24T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"] & { ai?: AiGateway; speech?: SpeechService };
let admin: SessionUser;
let speechDown = false;
let seq = 0;
const essayPrompts: string[] = [];

const ESSAY_CRITERIA = ["Coherence and Cohesion", "Lexical Resource", "Grammatical Range and Accuracy"];
const fakeAi: AiGateway = {
  completeJson: async (request) => {
    const speaking = request.schema.safeParse({ criteria: CRITERIA.map((name) => ({ name, band: 6, feedback: "Clear." })), examples: [] });
    if (speaking.success) return speaking.data;
    essayPrompts.push(JSON.stringify(request));
    const first = essayPrompts.at(-1)!.includes("Task Achievement") ? "Task Achievement" : "Task Response";
    return request.schema.parse({ criteria: [first, ...ESSAY_CRITERIA].map((name) => ({ name, score: 7, feedback: "Clear." })) });
  },
};
const fakeSpeech: SpeechService = {
  transcribe: async () => {
    if (speechDown) throw new Error("speech down");
    return { text: "…", language: "en", durationSeconds: 60, words: Array.from({ length: 120 }, (_, index) => ({ word: `word${index % 37}`, start: index * 0.5, end: index * 0.5 + 0.4 })) };
  },
};

const json = (test: unknown = fakePracticeTest()) => JSON.stringify(test);
const upload = (test?: unknown, user = admin) => runAs(uploadPracticeTestDefinition, { json: json(test) }, user, deps);
const setStatus = async (formId: string, status: "live" | "retired") => expectOk(await runAs(setFormStatusDefinition, { formId, status }, admin, deps));
const start = (user: SessionUser, formId: string) => runAs(startAttemptDefinition, { formId }, user, deps);
const view = (user: SessionUser, attemptId: string) => getCandidateView(user, attemptId, deps);

async function published(): Promise<string> {
  const { formId } = expectOk(await upload());
  await setStatus(formId, "live");
  return formId;
}

/** Question ids by exam number, for the section that's open now. */
async function openQuestions(user: SessionUser, attemptId: string): Promise<Map<number, string>> {
  return new Map((await view(user, attemptId)).current!.questions.map((question) => [question.number, question.id]));
}

async function save(user: SessionUser, attemptId: string, questionId: string, value: string | string[]) {
  seq += 1;
  return runAs(saveAnswerDefinition, { attemptId, questionId, value, seq }, user, deps);
}

async function finish(user: SessionUser, attemptId: string, section?: number) {
  return expectOk(await runAs(finishSectionDefinition, section === undefined ? { attemptId } : { attemptId, section }, user, deps));
}

const ESSAY = Array.from({ length: 260 }, (_, index) => `word${index}`).join(" ");

/** Reading: 1 (wrong), 4 and 5 right, the matching question with 3 of 7 right. Total 5. Then both essays. */
async function takeTest(user: SessionUser, formId: string): Promise<string> {
  const { attemptId } = expectOk(await start(user, formId));
  const reading = await openQuestions(user, attemptId);
  const matching = fakePracticeTest().reading.questions[13]!.answer;
  expectOk(await save(user, attemptId, reading.get(1)!, "TRUE"));
  expectOk(await save(user, attemptId, reading.get(4)!, fakeAnswer(4).toUpperCase()));
  expectOk(await save(user, attemptId, reading.get(5)!, fakeAnswer(5)));
  expectOk(await save(user, attemptId, reading.get(14)!, matching.map((answer, index) => (index < 3 ? answer : ""))));
  await finish(user, attemptId, 0);
  const writing = await openQuestions(user, attemptId);
  expectOk(await save(user, attemptId, writing.get(1)!, ESSAY));
  expectOk(await save(user, attemptId, writing.get(2)!, ESSAY));
  await finish(user, attemptId, 1);
  return attemptId;
}

const webm = () => new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
async function speak(user: SessionUser, attemptId: string) {
  for (const item of (await getOwnSpeaking(user, attemptId))!.items) expectOk(await runAs(uploadAnswerDefinition, { attemptId, item: item.key, body: webm() }, user, deps));
  expectOk(await runAs(submitSpeakingDefinition, { attemptId }, user, deps));
}

/** Not real sound: only the first bytes of an MP3, with a number to tell them apart. */
const mp3 = (id: number) => new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, id, 1, 2, 3, 4, 5]);
const partName = (part: number) => `made-up-part-${part}.mp3`;
const addAudio = (formId: string, name: string, body = mp3(1), user = admin) => runAs(uploadPracticeAudioDefinition, { formId, name, body }, user, deps);
const storedFiles = async () => (await mongoose.connection.db!.listCollections().toArray()).some((collection) => collection.name === "files.files") ? mongoose.connection.collection("files.files").countDocuments() : 0;

describe("beta IELTS practice test", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = { ...testDeps(db.uri, time.clock).deps, ai: fakeAi, speech: fakeSpeech };
    await Promise.all([TestFormModel.init(), QuestionModel.init()]);
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    speechDown = false;
    essayPrompts.length = 0;
    clearSettingsCache();
    time.set("2026-12-24T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
    admin = await makeUser("admin");
  });

  describe("upload and publish", () => {
    it("only someone with mock:publish can upload, and it stays a hidden draft until published", async () => {
      for (const role of ["student", "content_editor"] as const) expect(await upload(undefined, await makeUser(role))).toMatchObject({ ok: false, status: 403 });
      const { formId, outcome } = expectOk(await upload());
      expect(outcome).toBe("created");
      const student = await makeUser("student");
      expect(await listCatalogue(student, time.clock.now())).toEqual([]);
      expect(await getPracticeTestPage(student, formId, time.clock.now())).toBeNull();
      expect(await start(student, formId)).toMatchObject({ ok: false, status: 404 });
      expect(await runAs(startSpeakingDefinition, { mode: "full", formId }, student, deps)).toMatchObject({ ok: false, status: 404 });

      await setStatus(formId, "live");
      const [item] = await listCatalogue(student, time.clock.now());
      expect(item).toMatchObject({ title: "IELTS practice test 1: Reading, Writing and Speaking", beta: true, access: "free", sections: ["Reading", "Writing", "Speaking"] });
    });

    it("is marked as AI-written and unchecked, and publishing doesn't claim a review", async () => {
      const formId = await published();
      const questions = await QuestionModel.find().lean();
      expect(questions).toHaveLength(36);
      for (const question of questions) expect(question).toMatchObject({ origin: "ai_unreviewed", reviewedBy: null, status: "live" });
      expect((await getPracticeTestPreview(formId))?.sections[0]?.questions[0]?.answer).toEqual(["FALSE"]);
    });

    it("the same file twice, even at the same moment, makes no duplicates", async () => {
      const both = await Promise.all([upload(), upload()]);
      expect(new Set(both.map((outcome) => expectOk(outcome).formId)).size).toBe(1);
      expect(expectOk(await upload()).outcome).toBe("unchanged");
      expect([await TestFormModel.countDocuments(), await QuestionModel.countDocuments(), await StimulusModel.countDocuments()]).toEqual([1, 36, 4]);
    });

    it("a corrected file replaces a draft, but never a test that has been published", async () => {
      const { formId } = expectOk(await upload());
      const corrected = fakePracticeTest();
      corrected.reading.questions[0]!.stem = "A corrected made-up statement.";
      expect(expectOk(await upload(corrected))).toEqual({ formId, outcome: "replaced", missingAudio: [] });
      expect([await TestFormModel.countDocuments(), await QuestionModel.countDocuments()]).toEqual([1, 36]);
      for (const status of ["live", "retired"] as const) {
        await setStatus(formId, status);
        expect(await upload()).toMatchObject({ ok: false, status: 409 });
        expect(expectOk(await upload(corrected)).outcome).toBe("unchanged");
      }
    });

    it("a broken file saves nothing", async () => {
      const broken = fakePracticeTest();
      broken.reading.questions.pop();
      expect(await upload(broken)).toMatchObject({ ok: false, status: 400 });
      expect([await TestFormModel.countDocuments(), await QuestionModel.countDocuments(), await StimulusModel.countDocuments()]).toEqual([0, 0, 0]);
    });

    it("its questions stay out of practice sets, other tests and the authors' lists", async () => {
      await published();
      const question = await QuestionModel.findOne({ section: "reading" }).lean();
      expect(await listQuestionsForAuthors({})).toEqual([]);
      expect(await runAs(transitionQuestionDefinition, { questionId: question!._id, to: "retired" }, admin, deps)).toMatchObject({ ok: false, status: 404 });
      const section = { key: "reading", title: "Reading", minutes: 10, questionKeys: [] as string[], hardQuestionKeys: [], routeFrom: null, thresholdPercent: 60, poolCount: 5 };
      const base = { exam: "IELTS", description: "", free: true };
      const practice = expectOk(await runAs(createFormDefinition, { ...base, formKey: "practice", title: "Practice", mode: "practice", sections: [section] }, admin, deps));
      await setStatus(practice.id, "live");
      expect(await start(await makeUser("student"), practice.id)).toMatchObject({ ok: false });
      expect(await runAs(createFormDefinition, { ...base, formKey: "other", title: "Other", mode: "full", sections: [{ ...section, questionKeys: [question!.questionKey], poolCount: 0 }] }, admin, deps)).toMatchObject({ ok: false });
    });
  });

  describe("Listening recordings", () => {
    it("matches each file to its part by name, and can't be published until all four are there", async () => {
      const { formId, missingAudio } = expectOk(await upload(fakeIeltsWithListening()));
      expect(missingAudio).toEqual([1, 2, 3, 4].map(partName));
      for (const part of [4, 2, 1]) expectOk(await addAudio(formId, partName(part), mp3(part)));
      expect(await runAs(setFormStatusDefinition, { formId, status: "live" }, admin, deps)).toMatchObject({ ok: false });
      expect((await getPracticeTestPreview(formId))?.missingAudio).toEqual([partName(3)]);
      expect(expectOk(await addAudio(formId, partName(3).toUpperCase(), mp3(3))).missingAudio).toEqual([]);

      const preview = await getPracticeTestPreview(formId);
      const heard = await Promise.all(preview!.stimuli.filter((stimulus) => stimulus.kind === "audio").map(async (stimulus) => [stimulus.audioName, expectOk(await runAs(previewPracticeAudioDefinition, { stimulusId: stimulus._id }, admin, deps)).bytes[10]]));
      expect(Object.fromEntries(heard)).toEqual({ [partName(1)]: 1, [partName(2)]: 2, [partName(3)]: 3, [partName(4)]: 4 });
      await setStatus(formId, "live");
      expect(await addAudio(formId, partName(1))).toMatchObject({ ok: false, status: 409 });
    });

    it("refuses other people, unknown names and files that aren't MP3s", async () => {
      const { formId } = expectOk(await upload(fakeIeltsWithListening()));
      const student = await makeUser("student");
      expect(await addAudio(formId, partName(1), mp3(1), student)).toMatchObject({ ok: false, status: 403 });
      expect(await addAudio(formId, "another.mp3")).toMatchObject({ ok: false, status: 400 });
      expect(await addAudio(formId, partName(1), webm())).toMatchObject({ ok: false, status: 400 });
      expectOk(await addAudio(formId, partName(1)));
      const part = (await getPracticeTestPreview(formId))!.stimuli.find((stimulus) => stimulus.audioFileId)!;
      expect(await runAs(previewPracticeAudioDefinition, { stimulusId: part._id }, student, deps)).toMatchObject({ ok: false, status: 403 });
    });

    it("a corrected file keeps the recordings, and nothing is left behind when one is replaced", async () => {
      const { formId } = expectOk(await upload(fakeIeltsWithListening()));
      for (const part of [1, 2, 3, 4]) expectOk(await addAudio(formId, partName(part), mp3(part)));
      const files = await storedFiles();
      expect(files).toBe(4);
      expectOk(await addAudio(formId, partName(1), mp3(9)));
      const corrected = fakeIeltsWithListening();
      corrected.listening.recordings[0]!.intro = "A corrected made-up introduction.";
      expect(expectOk(await upload(corrected))).toEqual({ formId, outcome: "replaced", missingAudio: [] });
      expect(await storedFiles()).toBe(files);
      // Back to the file without Listening: the recordings go too.
      expect(expectOk(await upload())).toEqual({ formId, outcome: "replaced", missingAudio: [] });
      expect(await StimulusModel.countDocuments({ kind: "audio" })).toBe(0);
    });
  });

  it("all six exams can be uploaded, each free as test 1 and with its skills saved", async () => {
    for (const exam of ["SAT", "GRE", "GMAT", "UCAT", "LNAT"] as const) {
      const { formId } = expectOk(await upload(fakeExam(exam)));
      const preview = await getPracticeTestPreview(formId);
      expect(preview).toMatchObject({ exam, free: true, status: "draft", check: null, speaking: [], title: `${exam} practice test 1` });
      expect(preview?.sections[0]?.questions[0]).toMatchObject({ number: 1, skillTags: ["Made-up reading"] });
    }
    expect((await getPracticeTestPreview(expectOk(await upload(fakeExam("SAT", 2))).formId))?.free).toBe(false);
  });

  describe("the other five exams", () => {
    const live = async (exam: Parameters<typeof fakeExam>[0]) => {
      const { formId } = expectOk(await upload(fakeExam(exam)));
      await setStatus(formId, "live");
      const student = await makeUser("student");
      return { formId, student, attemptId: expectOk(await start(student, formId)).attemptId };
    };

    it("numbers run on through the sections, half minutes work, and nothing secret is sent", async () => {
      const { formId, student, attemptId } = await live("UCAT");
      expect(await getPracticeTestPage(student, formId, time.clock.now())).toMatchObject({ exam: "UCAT", hasSpeaking: false, sections: [{ minutes: 8.5, questions: 5 }, { minutes: 4.5, questions: 1 }] });
      const first = (await view(student, attemptId)).current!;
      expect(Date.parse(first.deadlineAt) - Date.parse(first.serverNow)).toBe(8.5 * 60_000);
      const ids = await openQuestions(student, attemptId);
      expectOk(await save(student, attemptId, ids.get(3)!, ["One", "Three"]));
      expectOk(await save(student, attemptId, ids.get(5)!, ["Yes", "Down"]));
      expect(await save(student, attemptId, ids.get(5)!, "Yes")).toMatchObject({ ok: false, status: 400 });
      expect(JSON.stringify(first)).not.toMatch(/Made-up explanation|Made-up pairs|"answer"/);
      // The next section starts when the first one's time ended.
      time.advanceMinutes(9);
      const second = (await view(student, attemptId)).current!;
      expect(second.questions.map((question) => question.number)).toEqual([6]);
      expect(Date.parse(second.deadlineAt) - Date.parse(second.serverNow)).toBe(4 * 60_000);
    });

    const LNAT = { criteria: ["Argument", "Structure", "Clarity"].map((name) => ({ name, score: 4, feedback: "Clear." })) };

    it("LNAT: the student chooses a title, and the AI marks the essay against that title", async () => {
      const ai = deps.ai;
      const prompts: string[] = [];
      deps.ai = { completeJson: async (request) => { prompts.push(request.user); return request.schema.parse(LNAT); } };
      try {
        const { student, attemptId } = await live("LNAT");
        await finish(student, attemptId, 0);
        const [essay] = (await view(student, attemptId)).current!.questions;
        expect(essay).toMatchObject({ options: ["Made-up title one.", "Made-up title two.", "Made-up title three."] });
        for (const wrong of ["Just text", ["A title of my own", "Text"]]) expect(await save(student, attemptId, essay!.id, wrong)).toMatchObject({ ok: false, status: 400 });
        expectOk(await save(student, attemptId, essay!.id, ["Made-up title two.", ESSAY]));
        await finish(student, attemptId, 1);
        await runMockEngineJob(deps);
        expect(prompts).toHaveLength(1);
        expect(prompts[0]).toContain("Task: Made-up title two.");
        expect(prompts[0]).not.toContain("Made-up title one.");
        expect((await getResult(student, attemptId))?.essays).toMatchObject([{ stem: "Made-up title two.", words: 260, score: 4 }]);
      } finally {
        deps.ai = ai;
      }
    });

    it("when our AI limit is reached, the essay is kept, says so, and is marked later", async () => {
      const ai = deps.ai;
      deps.ai = { completeJson: async (request) => request.schema.parse(LNAT) };
      const { env } = deps;
      try {
        const { student, attemptId } = await live("LNAT");
        await finish(student, attemptId, 0);
        const [essay] = (await view(student, attemptId)).current!.questions;
        expectOk(await save(student, attemptId, essay!.id, ["Made-up title one.", ESSAY]));
        await finish(student, attemptId, 1);
        deps.env = { ...env, paidCallsOff: true };
        for (let i = 0; i < 5; i += 1) {
          await runMockEngineJob(deps);
          time.advanceMinutes(61);
        }
        expect((await getResult(student, attemptId))?.essays).toMatchObject([{ status: "queued", waiting: "limit", words: 260, score: null }]);
        deps.env = env;
        await runMockEngineJob(deps);
        expect(await getResult(student, attemptId)).toMatchObject({ status: "completed", essays: [{ waiting: null, score: 4 }] });
      } finally {
        deps.ai = ai;
        deps.env = env;
      }
    });
  });

  describe("Mark as checked", () => {
    const check = { name: "Made-up Checker", qualification: "Made-up certificate", checkedOn: "2026-12-24" };
    const mark = (formId: string, value: typeof check | null, user = admin) => runAs(setPracticeTestCheckDefinition, { formId, check: value }, user, deps);

    it("on a published test, students stop seeing the beta label and never see the checker", async () => {
      const formId = await published();
      const student = await makeUser("student");
      const { attemptId } = expectOk(await start(student, formId));
      const beta = "Beta: not yet checked by an IELTS teacher";
      const seen = async () => [(await getPracticeTestPage(student, formId, time.clock.now()))?.label, (await listCatalogue(student, time.clock.now()))[0]?.label, (await view(student, attemptId)).label];
      expect(await seen()).toEqual([beta, beta, beta]);
      expect(await mark(formId, check, student)).toMatchObject({ ok: false, status: 403 });
      expectOk(await mark(formId, check));
      expect(await seen()).toEqual([null, null, null]);
      expect(JSON.stringify([await getPracticeTestPage(student, formId, time.clock.now()), await listCatalogue(student, time.clock.now()), await view(student, attemptId)])).not.toContain("Made-up Checker");
      expect((await getPracticeTestPreview(formId))?.check).toEqual(check);
      expect(await QuestionModel.countDocuments({ origin: "ai_unreviewed" })).toBe(0);

      expectOk(await mark(formId, null));
      expect(await seen()).toEqual([beta, beta, beta]);
      const actions = (await mongoose.connection.collection("auditLog").find({ action: /practice_test_check/ }).sort({ _id: 1 }).toArray()).map((entry) => entry.action);
      expect(actions).toEqual(["mock.practice_test_checked", "mock.practice_test_check_removed"]);
    });

    it("needs a name, a qualification and a date that isn't in the future", async () => {
      const formId = await published();
      for (const wrong of [{ ...check, name: " " }, { ...check, qualification: "" }, { ...check, checkedOn: "2026-12-25" }, { ...check, checkedOn: "" }]) expect(await mark(formId, wrong)).toMatchObject({ ok: false, status: 400 });
    });

    it("a checked test still gives no band and saves nothing to the profile", async () => {
      expectOk(await runAs(setScaleDefinition, { exam: "IELTS", section: "reading", rows: [{ minRaw: 0, score: 4 }], sourceNote: "made up" }, admin, deps));
      const formId = await published();
      expectOk(await mark(formId, check));
      const student = await makeUser("student");
      const attemptId = await takeTest(student, formId);
      await runMockEngineJob(deps);
      const result = await getResult(student, attemptId);
      expect(result).toMatchObject({ overall: null, beta: { label: null } });
      expect(result?.sections.every((section) => section.scaled === null || section.key === "writing")).toBe(true);
      expect(await mongoose.connection.collection("testScores").countDocuments({ userId: student.id })).toBe(0);
    });
  });

  it("sends no answers or explanations to the browser before the test is submitted", async () => {
    const formId = await published();
    const student = await makeUser("student");
    const sent: unknown[] = [];
    const record = <T,>(value: T): T => {
      sent.push(value);
      return value;
    };
    record(await listCatalogue(student, time.clock.now()));
    record(await getPracticeTestPage(student, formId, time.clock.now()));
    const { attemptId } = expectOk(record(await start(student, formId)));
    for (const section of [0, 1]) {
      const open = record(await view(student, attemptId)).current!;
      const [first] = open.questions;
      seq += 1;
      record(await runAs(saveAnswersBatchDefinition, { attemptId, answers: [{ questionId: first!.id, value: "wrong", seq }] }, student, deps));
      record(await getResult(student, attemptId));
      record(await getStats(student));
      record(await getPracticeTestPage(student, formId, time.clock.now()));
      if (section === 0) record(await finish(student, attemptId, 0));
    }
    const text = JSON.stringify(sent);
    // The test really was sent, all but its answers.
    expect(text).toContain("Made-up statement 1.");
    expect(text).toContain("Made-up visits to Sampleton");
    for (const secret of ["zebraword", "Made-up explanation", '"answer":', "explanation", "ai_unreviewed", "Made-up shoes"]) expect(text).not.toContain(secret);
    // The choices are in the file's order, with no sign of which is right.
    const matching = fakePracticeTest().reading.questions[13]!;
    expect(text).toContain(JSON.stringify(matching.options));
    expect(text).not.toContain(JSON.stringify(matching.answer));

    await finish(student, attemptId, 1);
    expect(JSON.stringify(await getResult(student, attemptId))).toContain("Made-up explanation 4.");
  });

  it("numbers 1 to 40, with each question's own buttons and passage, and the Task 1 table", async () => {
    const formId = await published();
    const student = await makeUser("student");
    const { attemptId } = expectOk(await start(student, formId));
    const reading = (await view(student, attemptId)).current!;
    expect(reading.questions[13]).toMatchObject({ number: 14, count: 7 });
    expect(reading.questions.at(-1)).toMatchObject({ number: 40, count: 1 });
    expect(reading.questions.find((question) => question.number === 32)?.options).toEqual(["YES", "NO", "NOT GIVEN"]);
    expect(reading.stimuli.map((stimulus) => stimulus.title)).toEqual(["The made-up bridge", "The made-up garden", "The made-up clock"]);
    expect(Date.parse(reading.deadlineAt) - Date.parse(reading.serverNow)).toBe(60 * 60_000);
    await finish(student, attemptId, 0);
    const writing = (await view(student, attemptId)).current!;
    expect(Date.parse(writing.deadlineAt) - Date.parse(writing.serverNow)).toBe(60 * 60_000);
    expect(writing.stimuli[0]?.table?.rows).toEqual([["Park", "111", "222", "333"], ["Library", "444", "555", "666"]]);
  });

  describe("closing the page or losing the internet", () => {
    it("keeps the answers, and the clock runs on through Reading into Writing", async () => {
      const formId = await published();
      const student = await makeUser("student");
      const { attemptId } = expectOk(await start(student, formId));
      const reading = await openQuestions(student, attemptId);
      expectOk(await save(student, attemptId, reading.get(4)!, fakeAnswer(4)));

      // Back after 20 minutes: same answers, 40 minutes left, and no second attempt.
      time.advanceMinutes(20);
      expect(expectOk(await start(student, formId)).attemptId).toBe(attemptId);
      const back = (await view(student, attemptId)).current!;
      expect(back.answers[reading.get(4)!]?.value).toBe(fakeAnswer(4));
      expect(Date.parse(back.deadlineAt) - Date.parse(back.serverNow)).toBe(40 * 60_000);

      // Answers typed offline arrive together once the connection is back.
      expectOk(await runAs(saveAnswersBatchDefinition, { attemptId, answers: [5, 6].map((number) => ({ questionId: reading.get(number)!, value: fakeAnswer(number), seq: 1000 + number })) }, student, deps));

      // Away until 70 minutes: Reading closed at 60, and Writing has used 10 of its minutes.
      time.advanceMinutes(50);
      const writing = (await view(student, attemptId)).current!;
      expect(writing.key).toBe("writing");
      expect(Date.parse(writing.deadlineAt) - Date.parse(writing.serverNow)).toBe(50 * 60_000);
      expect(await save(student, attemptId, reading.get(7)!, fakeAnswer(7))).toMatchObject({ ok: false });
      expectOk(await save(student, attemptId, writing.questions[1]!.id, ESSAY));

      // Never came back: the whole test is sent in with what was saved.
      time.advanceMinutes(60);
      await runMockEngineJob(deps);
      expect((await view(student, attemptId)).current).toBeNull();
      const result = await getResult(student, attemptId);
      expect(result?.beta).toMatchObject({ score: 3, outOf: 40 });
      expect(result?.essays[1]?.words).toBe(260);
    });

    it("gone for three hours: both sections close at their own times", async () => {
      const formId = await published();
      const student = await makeUser("student");
      const { attemptId } = expectOk(await start(student, formId));
      time.advanceMinutes(180);
      expect((await view(student, attemptId)).status).not.toBe("in_progress");
      const attempt = await ExamAttemptModel.findById(attemptId).lean();
      expect(attempt?.sections[1]?.deadlineAt?.toISOString()).toBe("2026-12-24T11:00:00.000Z");
    });

    it("a late click on Finish Reading can't close Writing", async () => {
      const formId = await published();
      const student = await makeUser("student");
      const { attemptId } = expectOk(await start(student, formId));
      time.advanceMinutes(61);
      await finish(student, attemptId, 0);
      await finish(student, attemptId, 0);
      expect((await view(student, attemptId)).current?.key).toBe("writing");
    });
  });

  it("results: Reading out of 40 with no band, AI estimates for Writing, no overall, nothing on the profile", async () => {
    expectOk(await runAs(setScaleDefinition, { exam: "IELTS", section: "reading", rows: [{ minRaw: 0, score: 4 }, { minRaw: 3, score: 5 }], sourceNote: "made up" }, admin, deps));
    const formId = await published();
    const student = await makeUser("student");
    const attemptId = await takeTest(student, formId);
    await runMockEngineJob(deps);
    const result = await getResult(student, attemptId);
    expect(result).toMatchObject({ status: "completed", overall: null });
    expect(result?.beta).toMatchObject({ score: 5, outOf: 40 });
    expect(result?.sections.find((section) => section.key === "reading")?.scaled ?? null).toBeNull();
    expect(result?.essays.map((essay) => essay.score)).toEqual([7, 7]);
    const matching = result?.beta?.sections[0]?.groups[1]?.questions[0];
    expect(matching?.numbers).toBe("14–20");
    expect(matching?.parts.map((part) => [part.number, part.mark])).toEqual([[14, "right"], [15, "right"], [16, "right"], [17, "none"], [18, "none"], [19, "none"], [20, "none"]]);
    // The AI sees the Task 1 numbers, or it couldn't judge the report.
    expect(essayPrompts.some((prompt) => prompt.includes("Library | 444 | 555 | 666"))).toBe(true);

    const stats = await getStats(student);
    expect(stats.attempts).toMatchObject([{ overall: null, beta: { score: 5, outOf: 40 } }]);
    expect(stats.skills).toEqual([]);
    expect(await mongoose.connection.collection("testScores").countDocuments({ userId: student.id })).toBe(0);
    expect(await start(student, formId)).toMatchObject({ ok: false, status: 422 });
  });

  it("other exams' results: marks for each part, half marks, skills weakest first, every explanation", async () => {
    const { formId } = expectOk(await upload(fakeExam("UCAT")));
    await setStatus(formId, "live");
    const student = await makeUser("student");
    const { attemptId } = expectOk(await start(student, formId));
    const first = await openQuestions(student, attemptId);
    expectOk(await save(student, attemptId, first.get(1)!, "Green"));
    expectOk(await save(student, attemptId, first.get(4)!, "1,234"));
    await finish(student, attemptId, 0);
    const judgement = await openQuestions(student, attemptId);
    expectOk(await save(student, attemptId, judgement.get(6)!, "Made-up good"));
    await finish(student, attemptId, 1);

    const result = (await getResult(student, attemptId))!;
    expect(result).toMatchObject({ overall: null, essays: [], beta: { exam: "UCAT", score: 2.5, outOf: 6, hasSpeaking: false } });
    expect(result.beta!.sections.map(({ title, score, outOf }) => [title, score, outOf])).toEqual([["Decision Making", 2, 5], ["Situational Judgement", 0.5, 1]]);
    expect(result.beta!.skills.map(({ skill, score, outOf }) => [skill, score / outOf])).toEqual([["Made-up pairs", 0], ["Made-up rows", 0], ["Made-up reading", 0.5], ["Made-up judgement", 0.5], ["Made-up numbers", 1]]);
    const questions = result.beta!.sections.flatMap((section) => section.groups.flatMap((group) => group.questions));
    expect(questions.map((question) => question.numbers)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(questions.every((question) => question.explanation)).toBe(true);
    expect(questions.map((question) => question.parts[0]!.mark)).toEqual(["right", "none", "none", "right", "none", "half"]);
    expect(questions[4]!.parts[0]).toMatchObject({ yours: "", correct: "Made-up row A: Yes; Made-up row B: Down" });
    expect(await mongoose.connection.collection("testScores").countDocuments({ userId: student.id })).toBe(0);
  });

  it("recordings can be heard again and scripts read only after the test is handed in, by its owner", async () => {
    const { formId } = expectOk(await upload(fakeIeltsWithListening()));
    for (const part of [1, 2, 3, 4]) expectOk(await runAs(uploadPracticeAudioDefinition, { formId, name: `made-up-part-${part}.mp3`, body: mp3(part) }, admin, deps));
    await setStatus(formId, "live");
    const [student, other] = [await makeUser("student"), await makeUser("student")];
    const { attemptId } = expectOk(await start(student, formId));
    const stimulusId = (await view(student, attemptId)).current!.stimuli[0]!.id;
    const replay = (user: SessionUser) => runAs(replayDefinition, { attemptId, stimulusId }, user, deps);
    expect(await replay(student)).toMatchObject({ ok: false, status: 404 });
    for (const section of [0, 1, 2]) await finish(student, attemptId, section);
    expect(expectOk(await replay(student)).contentType).toBe("audio/mpeg");
    expectOk(await replay(student));
    expect(await replay(other)).toMatchObject({ ok: false, status: 404 });
    const listening = (await getResult(student, attemptId))!.beta!.sections[0]!;
    expect(listening.groups.map((group) => group.source?.recording?.length)).toEqual([3, 3, 3, 3]);
  });

  it("unpublishing stops new students, but anyone who has started can finish everything", async () => {
    const formId = await published();
    const [started, newcomer] = [await makeUser("student"), await makeUser("student")];
    const { attemptId } = expectOk(await start(started, formId));
    await setStatus(formId, "retired");

    expect(await listCatalogue(newcomer, time.clock.now())).toEqual([]);
    expect(await getPracticeTestPage(newcomer, formId, time.clock.now())).toBeNull();
    expect(await start(newcomer, formId)).toMatchObject({ ok: false, status: 404 });
    expect(await runAs(startSpeakingDefinition, { mode: "full", formId }, newcomer, deps)).toMatchObject({ ok: false, status: 404 });

    expect(await listCatalogue(started, time.clock.now())).toMatchObject([{ id: formId, openAttemptId: attemptId }]);
    expect(await getPracticeTestPage(started, formId, time.clock.now())).toMatchObject({ attempt: { attemptId } });
    expect(expectOk(await start(started, formId)).attemptId).toBe(attemptId);
    await finish(started, attemptId, 0);
    await finish(started, attemptId, 1);
    await runMockEngineJob(deps);
    expect((await getResult(started, attemptId))?.beta).toMatchObject({ score: 0, outOf: 40 });
    expectOk(await runAs(startSpeakingDefinition, { mode: "full", formId }, started, deps));

    await setStatus(formId, "live");
    expectOk(await start(newcomer, formId));
  });

  describe("Speaking", () => {
    it("uses this test's own Parts 1, 2 and 3, once, free, and saves nothing to the profile", async () => {
      const formId = await published();
      const student = await makeUser("student");
      const both = await Promise.all([1, 2].map(() => runAs(startSpeakingDefinition, { mode: "full", formId }, student, deps)));
      const attemptId = expectOk(both[0]!).attemptId;
      expect(expectOk(both[1]!).attemptId).toBe(attemptId);
      const own = await getOwnSpeaking(student, attemptId);
      expect(own?.items.map((item) => [item.key, item.prompt])).toEqual([
        ["p1q1", "Made-up shoes question one?"],
        ["p1q2", "Made-up shoes question two?"],
        ["p1q3", "Made-up rain question one?"],
        ["p1q4", "Made-up rain question two?"],
        ["p2q1", "Describe a made-up day."],
        ["p3q1", "Made-up discussion one?"],
        ["p3q2", "Made-up discussion two?"],
      ]);
      await speak(student, attemptId);
      expect(await getOwnSpeaking(student, attemptId)).toMatchObject({ status: "done", test: { formId }, result: { overall: 6 } });
      expect(await mongoose.connection.collection("testScores").countDocuments({ userId: student.id })).toBe(0);
      expect(await runAs(startSpeakingDefinition, { mode: "full", formId }, student, deps)).toMatchObject({ ok: false, status: 422 });
      // Other full Speaking tests stay locked.
      expect(await runAs(startSpeakingDefinition, { mode: "full" }, student, deps)).toMatchObject({ ok: false, status: 402 });
      expect(await runAs(startSpeakingDefinition, { mode: "part2" }, student, deps)).toMatchObject({ ok: false, status: 404 });
    });

    it("an under-18 waiting for a parent can't start it", async () => {
      const formId = await published();
      const teen = await makeUser("student", { status: "pending_guardian_consent", dateOfBirth: "2011-03-03" });
      expect(await runAs(startSpeakingDefinition, { mode: "full", formId }, teen, deps)).toMatchObject({ ok: false, status: 403, code: "CONSENT_REQUIRED" });
    });

    it("gives the attempt back when our scoring fails", async () => {
      const formId = await published();
      const student = await makeUser("student");
      const first = expectOk(await runAs(startSpeakingDefinition, { mode: "full", formId }, student, deps)).attemptId;
      speechDown = true;
      await speak(student, first);
      for (const minutes of [1, 5, 25]) {
        time.advanceMinutes(minutes);
        await runSpeakingJob(deps);
      }
      expect((await getPracticeTestPage(student, formId, time.clock.now()))?.speaking?.status).toBe("failed");
      const second = expectOk(await runAs(startSpeakingDefinition, { mode: "full", formId }, student, deps)).attemptId;
      expect(second).not.toBe(first);
    });
  });
});
