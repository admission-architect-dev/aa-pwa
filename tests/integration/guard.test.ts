import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { SettingModel } from "@/features/settings/server/setting.model";
import { clearSettingsCache } from "@/features/settings/server/settings";
import { explainDefinition } from "@/features/university-finder/server/universities";
import { AiUnavailableError } from "@/lib/ai/ai-errors";
import { type AiGateway, aiGatewayFor } from "@/lib/ai/gateway";
import { speechFor, type SpeechService } from "@/lib/ai/speech";
import { runGuardJob } from "@/lib/guard/guard-jobs";
import { JOB_TIMEOUT_MS, withJobLock } from "@/lib/guard/job-lock";
import { recordEmailUsage } from "@/lib/guard/spend";
import { SpendCounterModel, UsageModel } from "@/lib/guard/spend.model";

import { makeUser, movableClock, runAs, testDeps } from "../helpers/as-user";
import { startTestDb } from "../helpers/test-db";

const time = movableClock("2026-12-10T09:30:00Z");
let base: ReturnType<typeof testDeps>["deps"];

const request = (userId: string | null = null) => ({ system: "s", user: "u", schema: z.object({ ok: z.boolean() }), jsonSchema: {}, maxTokens: 100, requestId: "test-guard-1", userId });

/** A fake provider that counts calls and can be slowed down or made to fail. */
function fakeAi(options: { delayMs?: number; fail?: Error; tokens?: number } = {}) {
  const state = { calls: 0 };
  const ai: AiGateway = {
    completeJson: async (req) => {
      state.calls += 1;
      if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      if (options.fail) throw options.fail;
      req.onUsage?.({ promptTokens: options.tokens ?? 50, completionTokens: 0 });
      return req.schema.parse({ ok: true });
    },
  };
  return { ai, state };
}

async function setSetting(key: string, value: unknown) {
  await SettingModel.updateOne({ _id: key }, { $set: { value, updatedBy: "test", updatedAt: new Date() } }, { upsert: true });
  clearSettingsCache();
}

describe("GUARD cost and abuse controls", () => {
  let stop: () => Promise<void>;
  beforeAll(async () => {
    const db = await startTestDb();
    stop = db.stop;
    base = testDeps(db.uri, time.clock).deps;
  });
  afterAll(async () => stop());
  beforeEach(async () => {
    time.set("2026-12-10T09:30:00Z");
    for (const collection of await mongoose.connection.db!.listCollections().toArray()) {
      if (!collection.name.startsWith("system.")) await mongoose.connection.collection(collection.name).deleteMany({});
    }
    clearSettingsCache();
  });

  it("GUARD-12: every call writes a usage record with the real token count", async () => {
    const { ai } = fakeAi({ tokens: 2500 });
    await aiGatewayFor({ ...base, ai }).completeJson(request("u1"));
    const usage = await UsageModel.findOne({}).lean();
    expect(usage).toMatchObject({ provider: "ai", feature: "test-guard", userId: "u1", units: 2500, unitKind: "tokens", costMicro: 1000, ok: true });
    expect((await SpendCounterModel.findById("ai:2026-12").lean())?.committedMicro).toBe(1000);
  });

  it("GUARD-05 acceptance: 20 simultaneous requests with room for 1 make exactly 1 provider call", async () => {
    await setSetting("guard.budgetAiUsd", 1);
    await SpendCounterModel.create([{ _id: "ai:2026-12", provider: "ai", month: "2026-12", committedMicro: 1_000_000 - 50, alerted: [] }]);
    const { ai, state } = fakeAi({ delayMs: 20 });
    const gateway = aiGatewayFor({ ...base, ai });
    const results = await Promise.allSettled(Array.from({ length: 20 }, (_, index) => gateway.completeJson(request(`user-${index}`))));
    expect(state.calls).toBe(1);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected").every((result) => (result as PromiseRejectedResult).reason.code === "DEPENDENCY_UNAVAILABLE")).toBe(true);
  });

  it("GUARD-07: at most 2 calls in flight per user", async () => {
    const { ai, state } = fakeAi({ delayMs: 50 });
    const gateway = aiGatewayFor({ ...base, ai });
    const results = await Promise.allSettled([gateway.completeJson(request("same")), gateway.completeJson(request("same")), gateway.completeJson(request("same"))]);
    expect(state.calls).toBe(2);
    expect(results.filter((result) => result.status === "rejected").map((result) => (result as PromiseRejectedResult).reason.code)).toEqual(["RATE_LIMITED"]);
    // The slots are given back afterwards.
    await gateway.completeJson(request("same"));
    expect(state.calls).toBe(3);
  });

  it("GUARD-08: a provider 400 is one call, marked permanent, and the reservation is released", async () => {
    const { ai, state } = fakeAi({ fail: new AiUnavailableError("status 400", true) });
    await expect(aiGatewayFor({ ...base, ai }).completeJson(request("u1"))).rejects.toMatchObject({ permanent: true });
    expect(state.calls).toBe(1);
    expect((await SpendCounterModel.findById("ai:2026-12").lean())?.committedMicro).toBe(0);
  });

  it("GUARD-13 acceptance: past the cap, paid calls are refused and the rest keeps working; alerts at 50/80/100% go once", async () => {
    await setSetting("guard.budgetAiUsd", 1);
    await SpendCounterModel.create([{ _id: "ai:2026-12", provider: "ai", month: "2026-12", committedMicro: 600_000, alerted: [] }]);
    expect((await runGuardJob(base)).budgetAlerts).toBe(1);
    expect((await runGuardJob(base)).budgetAlerts).toBe(0);
    await SpendCounterModel.updateOne({ _id: "ai:2026-12" }, { $set: { committedMicro: 1_000_000 } });
    expect((await runGuardJob(base)).budgetAlerts).toBe(1);
    expect((await SpendCounterModel.findById("ai:2026-12").lean())?.alerted.sort((a, b) => a - b)).toEqual([50, 80, 100]);
    const { ai, state } = fakeAi();
    await expect(aiGatewayFor({ ...base, ai }).completeJson(request("u1"))).rejects.toMatchObject({ code: "DEPENDENCY_UNAVAILABLE" });
    expect(state.calls).toBe(0);
    // Emails still count but are never blocked.
    await recordEmailUsage("test", null, 3, time.clock.now());
    expect(await UsageModel.countDocuments({ provider: "email" })).toBe(1);
    // Raising the cap turns calls back on.
    await setSetting("guard.budgetAiUsd", 2);
    await aiGatewayFor({ ...base, ai }).completeJson(request("u1"));
    expect(state.calls).toBe(1);
  });

  it("GUARD-13: an hour above 3× the trailing average raises one spike alert", async () => {
    const at = (iso: string) => new Date(iso);
    const usage = (iso: string, costMicro: number) => ({ provider: "ai", feature: "x", userId: null, units: 1, unitKind: "tokens", costMicro, ok: true, at: at(iso) });
    await UsageModel.create([usage("2026-12-09T12:00:00Z", 100_000), usage("2026-12-10T03:00:00Z", 100_000), usage("2026-12-10T08:10:00Z", 2_000_000)] as never);
    expect((await runGuardJob(base)).spikes).toBe(1);
    expect((await runGuardJob(base)).spikes).toBe(0);
  });

  it("GUARD-14 acceptance: the kill switch (setting or environment) stops AI and speech; one provider can be stopped alone", async () => {
    const { ai, state } = fakeAi();
    const speech: SpeechService = { transcribe: async () => ({ text: "hi", language: "en", durationSeconds: 5, words: [] }) };
    await setSetting("guard.paidCallsOff", true);
    await expect(aiGatewayFor({ ...base, ai }).completeJson(request())).rejects.toMatchObject({ code: "DEPENDENCY_UNAVAILABLE" });
    await expect(speechFor({ ...base, speech }).transcribe(new Uint8Array(10), "audio/webm", "r")).rejects.toMatchObject({ code: "DEPENDENCY_UNAVAILABLE" });
    await setSetting("guard.paidCallsOff", false);
    await setSetting("guard.providersOff", ["speech"]);
    await aiGatewayFor({ ...base, ai }).completeJson(request());
    await expect(speechFor({ ...base, speech }).transcribe(new Uint8Array(10), "audio/webm", "r")).rejects.toMatchObject({ code: "DEPENDENCY_UNAVAILABLE" });
    await setSetting("guard.providersOff", []);
    await expect(aiGatewayFor({ ...base, env: { ...base.env, paidCallsOff: true }, ai }).completeJson(request())).rejects.toMatchObject({ code: "DEPENDENCY_UNAVAILABLE" });
    expect(state.calls).toBe(1);
  });

  it("GUARD-06: a client can't choose the model or token limit (unknown fields are refused)", async () => {
    const student = await makeUser("student");
    expect(await runAs(explainDefinition, { level: "masters", model: "gpt-5", max_tokens: 100000 }, student, base)).toMatchObject({ ok: false, status: 400 });
  });

  it("GUARD-10 acceptance: a job started twice at once runs once; a job past its time limit is stopped", async () => {
    let runs = 0;
    const slow = () => new Promise<string>((resolve) => setTimeout(() => resolve(String(++runs)), 50));
    const [first, second] = await Promise.allSettled([withJobLock("jobs.test", new Date(), slow), withJobLock("jobs.test", new Date(), slow)]);
    expect([first.status, second.status].sort()).toEqual(["fulfilled", "rejected"]);
    expect(runs).toBe(1);
    expect(((first.status === "rejected" ? first : second) as PromiseRejectedResult).reason.code).toBe("INVALID_STATE");
    await expect(withJobLock("jobs.slow", new Date(), () => new Promise((resolve) => setTimeout(resolve, 200)), 20)).rejects.toThrow(/timed out/);
    // The lock is freed afterwards.
    expect(await withJobLock("jobs.slow", new Date(), async () => "ok")).toBe("ok");
    expect(JOB_TIMEOUT_MS).toBeGreaterThan(0);
  });
});
