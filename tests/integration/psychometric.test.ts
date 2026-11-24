import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { EntitlementModel } from "@/features/payments/server/payment.model";
import { eraseUser } from "@/features/profiles/server/privacy";
import { EXPLANATION_FALLBACK, explainDefinition, explanationAgrees, getReportDefinition, publishBankDefinition, submitTestDefinition, unlockReportDefinition } from "@/features/psychometric/server/psy";
import { PsyResultModel } from "@/features/psychometric/server/psy.model";
import { STARTER_BANK } from "@/features/psychometric/riasec";
import type { AiGateway } from "@/lib/ai/gateway";

import { expectOk, makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-01T09:00:00Z");
let baseDeps: ReturnType<typeof testDeps>["deps"];
let deps: ReturnType<typeof testDeps>["deps"] & { ai?: AiGateway };

const answers = Object.fromEntries(STARTER_BANK.items.map((item) => [item.id, { I: 5, A: 4, S: 4 }[item.type as "I" | "A" | "S"] ?? 2]));

async function takeTest(user: Awaited<ReturnType<typeof makeUser>>) {
  return expectOk(await runAs(submitTestDefinition, { bankVersion: STARTER_BANK.version, answers }, user, deps));
}

describe("PSY career test", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    baseDeps = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    deps = baseDeps;
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
  });

  it("PSY-01: scores on the server from the versioned bank; incomplete or off-scale answers are refused", async () => {
    const student = await makeUser("student");
    expect((await takeTest(student)).code).toBe("IAS");
    const missing = Object.fromEntries(Object.entries(answers).filter(([id]) => id !== "q01"));
    expect(await runAs(submitTestDefinition, { bankVersion: STARTER_BANK.version, answers: missing }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(submitTestDefinition, { bankVersion: STARTER_BANK.version, answers: { ...answers, q02: 9 } }, student, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await runAs(submitTestDefinition, { bankVersion: "nope", answers }, student, deps)).toMatchObject({ ok: false, status: 409 });
  });

  it("PSY-01: a new bank version becomes active; earlier results keep theirs", async () => {
    const editor = await makeUser("content_editor");
    const items = STARTER_BANK.items.slice(0, 12).map((item, index) => ({ ...item, id: `n${index}` }));
    expect(await runAs(publishBankDefinition, { version: "v2", items: items.filter((item) => item.type !== "C") }, editor, deps)).toMatchObject({ ok: false, status: 400 });
    const balanced = (["R", "I", "A", "S", "E", "C"] as const).flatMap((type, index) => [{ id: `n${index}a`, type, text: `Activity ${type} one` }, { id: `n${index}b`, type, text: `Activity ${type} two` }]);
    expectOk(await runAs(publishBankDefinition, { version: "v2", items: balanced }, editor, deps));
    expect(await runAs(publishBankDefinition, { version: "v2", items: balanced }, editor, deps)).toMatchObject({ ok: false, status: 409 });
    expect(await runAs(publishBankDefinition, { version: "v3", items: balanced }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 403 });
    const student = await makeUser("student");
    // The old version still scores (a test started before the switch).
    expectOk(await runAs(submitTestDefinition, { bankVersion: STARTER_BANK.version, answers }, student, deps));
    expect(expectOk(await runAs(submitTestDefinition, { bankVersion: "v2", answers: Object.fromEntries(balanced.map((item) => [item.id, item.type === "E" ? 5 : 2])) }, student, deps)).code).toBe("ERI");
  });

  it("PSY-03 acceptance: the full report can't be fetched without the entitlement or an unlock", async () => {
    const student = await makeUser("student");
    const { resultId } = await takeTest(student);
    const summary = expectOk(await runAs(getReportDefinition, { resultId }, student, deps));
    expect(summary).toMatchObject({ code: "IAS", full: false });
    expect(summary).not.toHaveProperty("percent");
    expect(summary).not.toHaveProperty("careers");
    expect(await runAs(explainDefinition, { resultId }, student, deps)).toMatchObject({ ok: false, status: 402 });
    expect(await runAs(unlockReportDefinition, { resultId }, student, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await runAs(getReportDefinition, { resultId }, await makeUser("student"), deps)).toMatchObject({ ok: false, status: 404 });

    await EntitlementModel.create([{ userId: student.id, featureKey: "psy_full_report", quantity: null, used: 0, scope: null, startsAt: new Date("2026-01-01"), expiresAt: null, sourceOrderId: "order-1", revokedAt: null, reminderSentAt: null, createdAt: new Date(), updatedAt: new Date() }] as never);
    const full = expectOk(await runAs(getReportDefinition, { resultId }, student, deps));
    expect(full).toMatchObject({ full: true, careers: expect.arrayContaining(["Data scientist"]) });
  });

  it("PSY-03: an assigned counsellor unlocks the full report", async () => {
    const student = await makeUser("student");
    const mentor = await makeUser("mentor");
    const { resultId } = await takeTest(student);
    expect(await runAs(unlockReportDefinition, { resultId }, mentor, deps)).toMatchObject({ ok: false, status: 404 });
    await mongoose.connection.collection("bookings").insertOne({ _id: crypto.randomUUID() as never, mentorId: mentor.id, studentId: student.id, status: "completed" });
    expectOk(await runAs(unlockReportDefinition, { resultId }, mentor, deps));
    expect(expectOk(await runAs(getReportDefinition, { resultId }, student, deps)).full).toBe(true);
  });

  it("PSY-02 acceptance: an AI explanation that contradicts the code is rejected", async () => {
    expect(explanationAgrees("Your IAS profile suggests research.", "IAS", "IAS")).toBe(true);
    expect(explanationAgrees("Your profile is really SEC, not IAS.", "IAS", "IAS")).toBe(false);
    expect(explanationAgrees("Fine.", "SEC", "IAS")).toBe(false);
    expect(explanationAgrees("You may like the sea and arts.", "IAS", "IAS")).toBe(true);

    const student = await makeUser("student");
    const { resultId } = await takeTest(student);
    await PsyResultModel.updateOne({ _id: resultId }, { $set: { unlockedBy: "staff" } });
    let call = 0;
    deps = { ...baseDeps, ai: { completeJson: async (request) => request.schema.parse(++call === 1 ? { code: "SEC", summary: "You are SEC." } : { code: "IAS", summary: "Your IAS code points to research and design." }) } };
    expect(expectOk(await runAs(explainDefinition, { resultId }, student, deps))).toEqual({ explanation: "Your IAS code points to research and design.", agreed: true });
    expect(call).toBe(2);

    const other = await makeUser("student");
    const second = await takeTest(other);
    await PsyResultModel.updateOne({ _id: second.resultId }, { $set: { unlockedBy: "staff" } });
    deps = { ...baseDeps, ai: { completeJson: async (request) => request.schema.parse({ code: "RIC", summary: "RIC." }) } };
    expect(expectOk(await runAs(explainDefinition, { resultId: second.resultId }, other, deps))).toEqual({ explanation: EXPLANATION_FALLBACK, agreed: false });
  });

  it("deleting an account removes career test results", async () => {
    const student = await makeUser("student");
    await takeTest(student);
    await eraseUser(student.id);
    expect(await PsyResultModel.countDocuments({ userId: student.id })).toBe(0);
  });
});
