import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { EntitlementModel } from "@/features/payments/server/payment.model";
import { clearSettingsCache } from "@/features/settings/server/settings";
import { CRITERIA, deleteRecordingsDefinition, getOwnSpeaking, runSpeakingJob, savePromptDefinition, setPromptStatusDefinition, startSpeakingDefinition, submitSpeakingDefinition, uploadAnswerDefinition } from "@/features/speaking-ai/server/speaking";
import { SpeakingAttemptModel } from "@/features/speaking-ai/server/speaking.model";
import type { AiGateway } from "@/lib/ai/gateway";
import type { SpeechService, Transcription } from "@/lib/ai/speech";
import type { SessionUser } from "@/lib/auth/session";
import { readFile } from "@/lib/storage/file-store";
import { DAY_MS } from "@/lib/time/clock";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let speechMode: "speech" | "silence" | "urdu" | "down" = "speech";
const fakeSpeech: SpeechService = {
  transcribe: async (): Promise<Transcription> => {
    if (speechMode === "down") throw new Error("speech api down");
    if (speechMode === "silence") return { text: "", language: "en", durationSeconds: 60, words: [] };
    const words = Array.from({ length: 120 }, (_, index) => ({ word: index % 10 === 0 ? "um" : `word${index % 37}`, start: index * 0.5, end: index * 0.5 + 0.4 }));
    return { text: "…", language: speechMode === "urdu" ? "urdu" : "en", durationSeconds: 60, words };
  },
};
const fakeAi: AiGateway = {
  completeJson: async (request) =>
    request.schema.parse({ criteria: CRITERIA.map((name, index) => ({ name, band: index === 0 ? 7 : 6, feedback: "Good range of ideas." })), examples: [{ original: "I very like travel", improved: "I really like travelling" }] }),
};
let deps: ReturnType<typeof testDeps>["deps"] & { ai?: AiGateway; speech?: SpeechService };
const webm = () => new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

async function prompts() {
  const editor = await makeUser("content_editor");
  const admin = await makeUser("admin");
  const add = async (part: number, questions: string[], points: string[] = []) => {
    const { id } = expectOk(await runAs(savePromptDefinition, { part, topic: `Topic ${part}`, questions, points, origin: "in_house" }, editor, deps));
    expectOk(await runAs(setPromptStatusDefinition, { promptId: id, status: "live" }, admin, deps));
  };
  await add(1, ["Do you work or study?", "Where is your hometown?", "Do you like music?", "What do you do at weekends?"]);
  await add(2, ["Describe a journey you remember"], ["where you went", "who you went with", "why you remember it"]);
  await add(3, ["Why do people travel?", "Is tourism good for cities?", "How will travel change?"]);
}

async function recordAll(user: SessionUser, attemptId: string) {
  const attempt = await getOwnSpeaking(user, attemptId);
  for (const item of attempt!.items) expectOk(await runAs(uploadAnswerDefinition, { attemptId, item: item.key, body: webm() }, user, deps));
  expectOk(await runAs(submitSpeakingDefinition, { attemptId }, user, deps));
}

describe("SPEAK IELTS speaking", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = { ...testDeps(db.uri, time.clock).deps, ai: fakeAi, speech: fakeSpeech };
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    speechMode = "speech";
    clearSettingsCache();
    time.set("2026-12-01T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
    await prompts();
  });

  it("QA #5 / AUTH-08: a teen waiting for parent approval can't start or record Speaking practice", async () => {
    await prompts();
    const teen = await makeUser("student", { status: "pending_guardian_consent", dateOfBirth: "2011-03-03" });
    expect(await runAs(startSpeakingDefinition, { mode: "part2" }, teen, deps)).toMatchObject({ ok: false, status: 403, code: "CONSENT_REQUIRED" });
    expect(await runAs(uploadAnswerDefinition, { attemptId: crypto.randomUUID(), item: "p2q1", body: webm() }, teen, deps)).toMatchObject({ ok: false, status: 403, code: "CONSENT_REQUIRED" });
  });

  it("scores a full test: four criteria, official rounding, transcript and replayable audio", async () => {
    const student = await makeUser("student");
    expect(await runAs(startSpeakingDefinition, { mode: "full" }, student, deps)).toMatchObject({ ok: false, status: 402 });
    await EntitlementModel.create([{ userId: student.id, featureKey: "speaking_premium", quantity: null, used: 0, scope: null, startsAt: new Date("2026-01-01"), expiresAt: null, sourceOrderId: null, revokedAt: null, reminderSentAt: null, createdAt: new Date() }]);
    const { attemptId } = expectOk(await runAs(startSpeakingDefinition, { mode: "full" }, student, deps));
    expect((await getOwnSpeaking(student, attemptId))?.items.map((item) => item.key)).toEqual(["p1q1", "p1q2", "p1q3", "p1q4", "p2q1", "p3q1", "p3q2", "p3q3"]);
    expect(await runAs(submitSpeakingDefinition, { attemptId }, student, deps)).toMatchObject({ ok: false, status: 400 });
    await recordAll(student, attemptId);
    const view = await getOwnSpeaking(student, attemptId);
    expect(view?.status).toBe("done");
    // (7 + 6 + 6 + 6) / 4 = 6.25 → 6.5
    expect(view?.result).toMatchObject({ overall: 6.5, pronunciationIndicative: true });
    expect(view?.items[0]?.transcript).toContain("um");
    expect(await mongoose.connection.collection("testScores").findOne({ userId: student.id, component: "speaking" })).toMatchObject({ source: "mock", score: 6.5 });
  });

  it("SPEAK-01 acceptance: a 20 MB file or a renamed .exe is rejected", async () => {
    const student = await makeUser("student");
    const { attemptId } = expectOk(await runAs(startSpeakingDefinition, { mode: "part2" }, student, deps));
    const big = new Uint8Array(20 * 1024 * 1024);
    big.set([0x1a, 0x45, 0xdf, 0xa3]);
    expect(await runAs(uploadAnswerDefinition, { attemptId, item: "p2q1", body: big }, student, deps)).toMatchObject({ ok: false, status: 413 });
    expect(await runAs(uploadAnswerDefinition, { attemptId, item: "p2q1", body: new Uint8Array([0x4d, 0x5a, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(uploadAnswerDefinition, { attemptId, item: "p2q1", body: webm() }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 404 });
  });

  it("SPEAK-02 acceptance: when the speech service is down, after 3 failures the attempt is returned to the quota", async () => {
    const student = await makeUser("student");
    const { attemptId } = expectOk(await runAs(startSpeakingDefinition, { mode: "part2" }, student, deps));
    expect(await runAs(startSpeakingDefinition, { mode: "part2" }, student, deps)).toMatchObject({ ok: false, status: 429 });
    speechMode = "down";
    await recordAll(student, attemptId);
    for (const minutes of [1, 5, 25]) {
      time.advanceMinutes(minutes);
      await runSpeakingJob(deps);
    }
    expect((await getOwnSpeaking(student, attemptId))?.status).toBe("failed");
    speechMode = "speech";
    expectOk(await runAs(startSpeakingDefinition, { mode: "part2" }, student, deps));
  });

  it("SPEAK-04 acceptance: silence or non-English gives no band", async () => {
    const quiet = await makeUser("student");
    speechMode = "silence";
    const first = expectOk(await runAs(startSpeakingDefinition, { mode: "part2" }, quiet, deps)).attemptId;
    await recordAll(quiet, first);
    expect((await getOwnSpeaking(quiet, first))?.result).toMatchObject({ overall: null, noScoreReason: "not_enough_speech" });
    const other = await makeUser("student");
    speechMode = "urdu";
    const second = expectOk(await runAs(startSpeakingDefinition, { mode: "part2" }, other, deps)).attemptId;
    await recordAll(other, second);
    expect((await getOwnSpeaking(other, second))?.result).toMatchObject({ overall: null, noScoreReason: "not_english" });
  });

  it("SPEAK-05 acceptance: audio is deleted after 90 days or on request; transcript and scores remain", async () => {
    const student = await makeUser("student");
    const { attemptId } = expectOk(await runAs(startSpeakingDefinition, { mode: "part2" }, student, deps));
    await recordAll(student, attemptId);
    const fileId = (await SpeakingAttemptModel.findById(attemptId).lean())?.items[0]?.fileId;
    time.set(new Date(time.clock.now().getTime() + 89 * DAY_MS).toISOString());
    expect((await runSpeakingJob(deps)).audioDeleted).toBe(0);
    time.set(new Date(time.clock.now().getTime() + 2 * DAY_MS).toISOString());
    expect((await runSpeakingJob(deps)).audioDeleted).toBe(1);
    expect(await readFile(fileId!)).toBeNull();
    const view = await getOwnSpeaking(student, attemptId);
    expect(view?.items[0]).toMatchObject({ hasAudio: false });
    expect(view?.result?.overall).toBe(6.5);

    const other = await makeUser("student");
    const second = expectOk(await runAs(startSpeakingDefinition, { mode: "part2" }, other, deps)).attemptId;
    await recordAll(other, second);
    expectOk(await runAs(deleteRecordingsDefinition, { attemptId: second }, other, deps));
    expect((await getOwnSpeaking(other, second))?.items[0]?.hasAudio).toBe(false);
  });
});
