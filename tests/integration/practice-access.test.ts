import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { finishSectionDefinition, getCandidateView, listCatalogue, saveAnswerDefinition, startAttemptDefinition } from "@/features/mock-engine/server/attempts";
import { setFormStatusDefinition } from "@/features/mock-engine/server/authoring";
import { getResult } from "@/features/mock-engine/server/grading";
import { allowExtraAttemptDefinition, getAdminTestAccess, giveTestAccessDefinition, removeTestAccessDefinition } from "@/features/mock-engine/server/practice-access";
import { getPracticeTestPage, uploadPracticeTestDefinition } from "@/features/mock-engine/server/practice-tests";
import { listLiveEntitlements } from "@/features/payments/server/entitlements";
import { EntitlementModel } from "@/features/payments/server/payment.model";
import { clearSettingsCache } from "@/features/settings/server/settings";
import { getOwnSpeaking, startSpeakingDefinition, submitSpeakingDefinition, uploadAnswerDefinition } from "@/features/speaking-ai/server/speaking";
import { tutorAllowance } from "@/features/test-prep-tutor/server/tutor";
import type { SessionUser } from "@/lib/auth/session";

import { fakeExam, fakePracticeTest } from "../fixtures/practice-test";
import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-24T09:00:00Z");
let deps: ReturnType<typeof testDeps>["deps"];
let admin: SessionUser;
let student: SessionUser;
let seq = 0;

const start = (user: SessionUser, formId: string) => runAs(startAttemptDefinition, { formId }, user, deps);
const speak = (user: SessionUser, formId: string) => runAs(startSpeakingDefinition, { mode: "full", formId }, user, deps);
const give = (exam: string, lastDay = "2027-01-10", user = admin, target = student) => runAs(giveTestAccessDefinition, { userId: target.id, exam, lastDay }, user, deps);
const remove = (exam: string, user = admin) => runAs(removeTestAccessDefinition, { userId: student.id, exam }, user, deps);
const allow = (formKey: string, user = admin) => runAs(allowExtraAttemptDefinition, { userId: student.id, formKey }, user, deps);
const page = (user: SessionUser, formId: string) => getPracticeTestPage(user, formId, time.clock.now());
const titles = async (user: SessionUser) => (await listCatalogue(user, time.clock.now())).map((item) => item.title);
const audits = (action: string) => mongoose.connection.collection("auditLog").countDocuments({ action });

async function live(test: unknown): Promise<string> {
  const { formId } = expectOk(await runAs(uploadPracticeTestDefinition, { json: JSON.stringify(test) }, admin, deps));
  expectOk(await runAs(setFormStatusDefinition, { formId, status: "live" }, admin, deps));
  return formId;
}
const ielts2 = () => ({ ...fakePracticeTest("fake-ielts-2"), title: "Made-up Academic practice test 2" });

/** Hands in every section, empty unless `answer` is given for the first question. */
async function handIn(attemptId: string, answer?: string) {
  if (answer) {
    const view = await getCandidateView(student, attemptId, deps);
    expectOk(await runAs(saveAnswerDefinition, { attemptId, questionId: view.current!.questions[0]!.id, value: answer, seq: (seq += 1) }, student, deps));
  }
  for (let section = 0; (await getCandidateView(student, attemptId, deps)).current; section += 1) expectOk(await runAs(finishSectionDefinition, { attemptId, section }, student, deps));
}
async function handInSpeaking(attemptId: string) {
  const body = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const item of (await getOwnSpeaking(student, attemptId))!.items) expectOk(await runAs(uploadAnswerDefinition, { attemptId, item: item.key, body }, student, deps));
  expectOk(await runAs(submitSpeakingDefinition, { attemptId }, student, deps));
}

describe("practice test access", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    deps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    clearSettingsCache();
    time.set("2026-12-24T09:00:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
    admin = await makeUser("admin");
    student = await makeUser("student");
  });

  it("only Admin and Super Admin can give, remove or allow, only to students, and never for a past day", async () => {
    for (const role of ["student", "mentor", "partner", "content_editor", "parent"] as const) {
      const other = await makeUser(role);
      expect(await give("SAT", "2027-01-10", other), role).toMatchObject({ ok: false, status: 403 });
      expect(await remove("SAT", other), role).toMatchObject({ ok: false, status: 403 });
      expect(await allow("x", other), role).toMatchObject({ ok: false, status: 403 });
    }
    expect(await give("SAT", "2026-12-23")).toMatchObject({ ok: false, status: 400 });
    expect(await give("SAT", "2027-01-10", admin, admin)).toMatchObject({ ok: false });
    expectOk(await give("SAT", "2026-12-24", await makeUser("super_admin")));
    expect(await audits("user.test_access_given")).toBe(1);
  });

  it("opens that exam's later tests only; other students see no locked test", async () => {
    const [sat, gre] = [await live(fakeExam("SAT", 2)), await live(fakeExam("GRE", 2))];
    const other = await makeUser("student");
    expect(await titles(student)).toEqual([]);
    expect(await start(student, sat)).toMatchObject({ ok: false, status: 402 });
    expect(await page(student, sat)).toBeNull();

    expectOk(await give("SAT"));
    expect(await listCatalogue(student, time.clock.now())).toMatchObject([{ id: sat, access: "premium", accessUntil: "2027-01-10T18:59:59.999Z" }]);
    expect(await page(student, sat)).not.toBeNull();
    expect(await start(student, gre)).toMatchObject({ ok: false, status: 402 });
    expect(await page(student, gre)).toBeNull();
    expect(await titles(other)).toEqual([]);

    const { attemptId } = expectOk(await start(student, sat));
    await handIn(attemptId);
    expect(await start(student, sat)).toMatchObject({ ok: false, status: 422 });
  });

  it("isn't the premium tutor, and shows on Payments as that exam's practice tests", async () => {
    const free = await tutorAllowance(student.id, time.clock.now());
    expectOk(await give("SAT"));
    expect(await tutorAllowance(student.id, time.clock.now())).toEqual(free);
    expect(await listLiveEntitlements(student.id, time.clock.now())).toMatchObject([{ label: "SAT practice tests", exam: true }]);
  });

  it("older premium with no exam still opens every exam's tests, but not the premium tutor", async () => {
    const sat = await live(fakeExam("SAT", 2));
    await EntitlementModel.create([{ userId: student.id, featureKey: "mock_premium", quantity: null, used: 0, scope: null, startsAt: new Date("2026-01-01"), expiresAt: null, sourceOrderId: "order", revokedAt: null, reminderSentAt: null, createdAt: new Date() }]);
    expectOk(await start(student, sat));
    expect((await tutorAllowance(student.id, time.clock.now())).premium).toBe(false);
    expect((await getAdminTestAccess(student.id, time.clock.now())).access).toEqual([{ exam: null, lastDay: null, removable: false }]);
  });

  it("stops by itself at the end of the last day in Pakistan, and a started test can be finished", async () => {
    const [first, second] = [await live(fakeExam("SAT", 2)), await live(fakeExam("SAT", 3))];
    expectOk(await give("SAT", "2026-12-24"));
    time.set("2026-12-24T18:50:00Z");
    const { attemptId } = expectOk(await start(student, first));
    time.set("2026-12-24T19:00:00Z");
    expect(await start(student, second)).toMatchObject({ ok: false, status: 402 });
    expect(expectOk(await start(student, first)).attemptId).toBe(attemptId);
    await handIn(attemptId, "Green");
    expect((await getResult(student, attemptId))?.beta?.score).toBe(1);
  });

  it("giving it again changes the end date, and Remove ends it at once", async () => {
    expectOk(await give("SAT"));
    expectOk(await give("SAT", "2027-02-01"));
    expectOk(await give("GRE"));
    expect((await getAdminTestAccess(student.id, time.clock.now())).access).toEqual([
      { exam: "GRE", lastDay: "2027-01-10", removable: true },
      { exam: "SAT", lastDay: "2027-02-01", removable: true },
    ]);
    expectOk(await remove("SAT"));
    expect((await getAdminTestAccess(student.id, time.clock.now())).access.map((item) => item.exam)).toEqual(["GRE"]);
    expect(await remove("SAT")).toMatchObject({ ok: false });
    expect(await audits("user.test_access_removed")).toBe(1);
  });

  it("IELTS access opens a later test's own Speaking, and no other Speaking premium", async () => {
    const formId = await live(ielts2());
    expect(await speak(student, formId)).toMatchObject({ ok: false, status: 402 });
    expectOk(await give("SAT"));
    expect(await speak(student, formId)).toMatchObject({ ok: false, status: 402 });
    expectOk(await give("IELTS"));
    const { attemptId } = expectOk(await speak(student, formId));
    expect((await getOwnSpeaking(student, attemptId))?.items[0]?.prompt).toBe("Made-up shoes question one?");
    expect(await runAs(startSpeakingDefinition, { mode: "full" }, student, deps)).toMatchObject({ ok: false, status: 402 });

    // Started in Speaking: they may finish the written part after access ends, and the other way round.
    expectOk(await remove("IELTS"));
    expectOk(await start(student, formId));
    expect(await titles(student)).toHaveLength(1);
  });

  describe("one more attempt", () => {
    it("starts the whole test again, Speaking included, and keeps the old attempt and results", async () => {
      const formId = await live(fakePracticeTest());
      const first = expectOk(await start(student, formId)).attemptId;
      expect(await allow("fake-ielts-1")).toMatchObject({ ok: false });
      await handIn(first, "FALSE");
      const spoken = expectOk(await speak(student, formId)).attemptId;
      await handInSpeaking(spoken);
      expect((await getAdminTestAccess(student.id, time.clock.now())).tests).toMatchObject([{ formKey: "fake-ielts-1", attempts: 1, state: "finished" }]);

      expectOk(await allow("fake-ielts-1"));
      expect(await allow("fake-ielts-1")).toMatchObject({ ok: false });
      expect(await audits("user.test_extra_attempt")).toBe(1);
      expect(await page(student, formId)).toMatchObject({ attempt: null, speaking: null });
      expect((await getAdminTestAccess(student.id, time.clock.now())).tests).toMatchObject([{ state: "can_start" }]);

      const second = expectOk(await start(student, formId)).attemptId;
      expect(second).not.toBe(first);
      expect(expectOk(await speak(student, formId)).attemptId).not.toBe(spoken);
      expect((await getResult(student, first))?.beta?.score).toBe(1);
      expect((await getOwnSpeaking(student, spoken))?.status).not.toBe("recording");
      await handIn(second);
      expect(await start(student, formId)).toMatchObject({ ok: false, status: 422 });
    });

    it("gives one attempt, even when the student presses Start several times at once", async () => {
      const formId = await live(fakeExam("LNAT"));
      await handIn(expectOk(await start(student, formId)).attemptId);
      expectOk(await allow("fake-lnat-1"));
      const ids = (await Promise.all([1, 2, 3].map(() => start(student, formId)))).map((outcome) => expectOk(outcome).attemptId);
      expect(new Set(ids).size).toBe(1);
      expect((await getAdminTestAccess(student.id, time.clock.now())).tests).toMatchObject([{ attempts: 2, state: "in_progress" }]);
    });
  });
});
