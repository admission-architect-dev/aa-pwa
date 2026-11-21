import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { LeadActivityModel, LeadModel } from "@/features/leads/server/lead.model";
import { submitLeadDefinition } from "@/features/leads/server/lead-submit";
import { SAMPLE_COOKIE, SAMPLE_FORM_KEY } from "@/features/mock-tests/constants/mock.constants";
import { MockAttemptModel, MockFormModel, MockItemModel } from "@/features/mock-tests/server/mock.model";
import { getGuestAttemptSummary, getSampleAttemptView, saveSampleAnswersDefinition, startSampleDefinition, submitSampleDefinition } from "@/features/mock-tests/server/sample-attempts";
import { claimSampleDefinition, dismissSampleDefinition } from "@/features/mock-tests/server/sample-claim";
import { sampleCleanupJobDefinition } from "@/features/mock-tests/server/sample-cleanup";
import { UserModel } from "@/lib/auth/user.model";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";

import { fakeFormFile } from "../fixtures/ielts-sample";
import { call, clockState, leadDeps, stubTurnstile } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, updateTag: () => undefined }));
vi.mock("@/lib/auth/session", async () => {
  const { permissionsFor, isRole } = await import("@/lib/permissions/roles");
  return {
    getSessionUser: async (headers: Headers) => {
      const id = headers.get("x-test-user");
      const role = headers.get("x-test-role");
      if (!id || !role || !isRole(role)) return null;
      return { id, role, status: "active", permissions: permissionsFor(role), sessionId: `session-${id}` };
    },
  };
});

const START = new Date("2026-11-21T09:00:00Z");
const as = (id: string, role: Role = "student") => ({ "x-test-user": id, "x-test-role": role });
const JOB = { authorization: "Bearer test-job-secret-that-is-long-enough-000" };

describe("IELTS sample claim and cleanup", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;
  let itemIds: string[];

  async function addUser(id: string, role: Role = "student", status: "active" | "pending_guardian_consent" = "active") {
    await UserModel.create({ _id: id, name: "Fake Student", email: `${id}@example.com`, emailVerified: true, role, status, dateOfBirth: "2000-01-15", createdAt: START, updatedAt: START });
  }
  async function finishedGuest() {
    const cookies = createMemoryCookieJar();
    await call(startSampleDefinition, { turnstileToken: "ok-token", utm: { source: "launch-event" } }, deps, { cookies });
    await call(saveSampleAnswersDefinition, { answers: [{ itemId: itemIds[0]!, value: "True", seq: 1 }] }, deps, { cookies });
    await call(submitSampleDefinition, {}, deps, { cookies });
    return cookies;
  }
  const claim = (cookies: ReturnType<typeof createMemoryCookieJar>, id: string, role: Role = "student") =>
    call(claimSampleDefinition, {}, deps, { cookies, headers: as(id, role) });

  beforeAll(async () => {
    db = await startTestDb();
    deps = leadDeps(db.uri);
    await Promise.all([MockAttemptModel.init(), MockFormModel.init(), MockItemModel.init(), LeadModel.init()]);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.stop();
  });
  beforeEach(async () => {
    clockState.now = START;
    stubTurnstile();
    await Promise.all([
      MockAttemptModel.deleteMany({}),
      MockFormModel.deleteMany({}),
      MockItemModel.deleteMany({}),
      LeadModel.deleteMany({}),
      LeadActivityModel.deleteMany({}),
      UserModel.deleteMany({}),
    ]);
    const file = fakeFormFile();
    const items = await MockItemModel.create(file.items.map((item) => ({ ...item, version: 1 })));
    itemIds = items.map((item) => item._id);
    await MockFormModel.create({ formKey: SAMPLE_FORM_KEY, version: 1, status: "live", title: file.title, passage: file.passage, itemIds, contentHash: "fake" });
  });

  it("needs a signed-in account", async () => {
    const outcome = await call(claimSampleDefinition, {}, deps, { cookies: await finishedGuest() });
    expect(!outcome.ok && outcome.status).toBe(401);
  });

  it("MOCK-13 guest attempt attaches to the new account and unlocks answers", async () => {
    await addUser("s1");
    const cookies = await finishedGuest();
    const outcome = await claim(cookies, "s1");
    expect(outcome.ok && outcome.data?.score.correct).toBe(1);
    expect(outcome.ok && outcome.data?.questions[0]).toMatchObject({ yourAnswer: "True", correct: true, correctAnswer: "True", explanation: "Fake explanation 1" });
    const attempt = await MockAttemptModel.findOne().lean();
    expect(attempt).toMatchObject({ userId: "s1", tokenHash: null, deleteAfter: null, claimedAt: START });
    expect(cookies.values.has(SAMPLE_COOKIE)).toBe(false);
  });

  it("MOCK-13 claim creates a converted ielts_sample lead without marketing consent", async () => {
    await addUser("s1");
    await claim(await finishedGuest(), "s1");
    const lead = await LeadModel.findOne({ email: "s1@example.com" }).lean();
    expect(lead).toMatchObject({ source: "ielts_sample", status: "converted", userId: "s1", contactConsent: false, marketingConsent: false });
    expect(lead?.utm.source).toBe("launch-event");
  });

  it("LEAD-05 an existing lead keeps its source, UTM and consent", async () => {
    await addUser("s1");
    await LeadModel.create({
      name: "Earlier",
      email: "s1@example.com",
      currentEmail: "s1@example.com",
      source: "enquiry",
      destination: "UK",
      contactConsent: true,
      marketingConsent: true,
      marketingConsentUpdatedAt: START,
      utm: { source: "first-touch", medium: null, campaign: null },
      slaDueAt: START,
      lastSubmittedAt: START,
    });
    await claim(await finishedGuest(), "s1");
    expect(await LeadModel.countDocuments()).toBe(1);
    const lead = await LeadModel.findOne().lean();
    expect(lead).toMatchObject({ source: "enquiry", contactConsent: true, marketingConsent: true });
    expect(lead?.utm.source).toBe("first-touch");
    expect(await LeadActivityModel.countDocuments({ leadId: lead?._id, type: "sample_completed" })).toBe(1);
  });

  it("keeps an earlier unsubscribe on a new sample lead", async () => {
    await addUser("s1");
    await LeadModel.create({ name: "Old", email: "s1@example.com", currentEmail: null, source: "enquiry", destination: "UK", contactConsent: true, marketingConsent: false, marketingConsentUpdatedAt: START, marketingOptedOutAt: START, slaDueAt: START, lastSubmittedAt: START, status: "lost" });
    await claim(await finishedGuest(), "s1");
    const lead = await LeadModel.findOne({ source: "ielts_sample" }).lean();
    expect(lead?.marketingOptedOutAt).toEqual(START);
  });

  it("parallel claims attach once and record one lead", async () => {
    await addUser("s1");
    const cookies = await finishedGuest();
    const results = await Promise.all([claim(cookies, "s1"), claim(cookies, "s1"), claim(cookies, "s1")]);
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await MockAttemptModel.countDocuments({ userId: "s1" })).toBe(1);
    expect(await LeadModel.countDocuments({ email: "s1@example.com" })).toBe(1);
  });

  it("a claim that loses the race after its first check still gets the result", async () => {
    await addUser("s1");
    const cookies = await finishedGuest();
    const lateRequest = createMemoryCookieJar({ [SAMPLE_COOKIE]: cookies.values.get(SAMPLE_COOKIE)! });
    expect((await claim(cookies, "s1")).ok).toBe(true);
    // The late request checked for an owned attempt before the winner finished.
    const spy = vi.spyOn(MockAttemptModel, "findOne").mockImplementationOnce((() => ({ lean: async () => null })) as never);
    const outcome = await claim(lateRequest, "s1");
    spy.mockRestore();
    expect(outcome.ok && outcome.data?.score.correct).toBe(1);
    expect(lateRequest.values.has(SAMPLE_COOKIE)).toBe(false);
    expect(await LeadModel.countDocuments({ email: "s1@example.com" })).toBe(1);
  });

  it("a user with a sample keeps it and the guest copy is discarded", async () => {
    await addUser("s1");
    await claim(await finishedGuest(), "s1");
    const original = await MockAttemptModel.findOne({ userId: "s1" }).lean();
    const second = await finishedGuest();
    const outcome = await claim(second, "s1");
    expect(outcome.ok).toBe(true);
    expect(await MockAttemptModel.countDocuments()).toBe(1);
    expect((await MockAttemptModel.findOne().lean())?._id).toBe(original?._id);
    expect(second.values.has(SAMPLE_COOKIE)).toBe(false);
  });

  it("refuses another browser's attempt", async () => {
    await addUser("s1");
    const stranger = await claim(createMemoryCookieJar({ [SAMPLE_COOKIE]: "guessed" }), "s1");
    expect(!stranger.ok && stranger.status).toBe(404);
  });

  it("a test still running can be added to the account and carried on", async () => {
    await addUser("s1");
    const running = createMemoryCookieJar();
    await call(startSampleDefinition, { turnstileToken: "ok-token" }, deps, { cookies: running });
    const outcome = await claim(running, "s1");
    expect(outcome.ok && outcome.data).toBeNull();
    const saved = await call(saveSampleAnswersDefinition, { answers: [{ itemId: itemIds[0]!, value: "True", seq: 1 }] }, deps, { cookies: createMemoryCookieJar(), headers: as("s1") });
    expect(saved.ok).toBe(true);
    const finished = await call(submitSampleDefinition, {}, deps, { cookies: createMemoryCookieJar(), headers: as("s1") });
    expect(finished.ok && finished.data.correct).toBe(1);
    expect(await LeadModel.countDocuments({ email: "s1@example.com" })).toBe(1);
  });

  it("C1 one student's saves can't lock out others on the same IP", async () => {
    const ip = "198.51.100.77";
    const noisy = createMemoryCookieJar();
    const quiet = createMemoryCookieJar();
    await call(startSampleDefinition, { turnstileToken: "ok-token" }, deps, { cookies: noisy, ip });
    await call(startSampleDefinition, { turnstileToken: "ok-token" }, deps, { cookies: quiet, ip });
    const answers = [{ itemId: itemIds[0]!, value: "True", seq: 1 }];
    for (let index = 0; index < 300; index += 1) await call(saveSampleAnswersDefinition, { answers }, deps, { cookies: noisy, ip });
    const blocked = await call(saveSampleAnswersDefinition, { answers }, deps, { cookies: noisy, ip });
    expect(!blocked.ok && blocked.error.code).toBe("RATE_LIMITED");
    expect((await call(saveSampleAnswersDefinition, { answers }, deps, { cookies: quiet, ip })).ok).toBe(true);
  }, 60_000);

  it("I1 a real enquiry replaces a sample-only lead and gets a reply clock", async () => {
    await addUser("s1");
    await claim(await finishedGuest(), "s1");
    const outcome = await call(
      submitLeadDefinition,
      { name: "Fake Student", email: "s1@example.com", destination: "UK", level: "Masters", message: "Fake question", contactConsent: true, marketingConsent: false, turnstileToken: "ok-token" },
      deps,
    );
    expect(outcome.ok).toBe(true);
    const current = await LeadModel.findOne({ currentEmail: "s1@example.com" }).lean();
    expect(current).toMatchObject({ source: "enquiry", status: "new", contactConsent: true, destination: "UK" });
    expect(await LeadModel.countDocuments({ email: "s1@example.com" })).toBe(2);
  });

  it("I2 signing in on a shared browser doesn't silently use the guest's test", async () => {
    await addUser("s2");
    const cookies = await finishedGuest();
    expect(await getSampleAttemptView(cookies, { id: "s2" }, deps)).toBeNull();
    expect((await getGuestAttemptSummary(cookies, deps))?.status).toBe("submitted");
    const save = await call(saveSampleAnswersDefinition, { answers: [{ itemId: itemIds[1]!, value: "True", seq: 2 }] }, deps, { cookies, headers: as("s2") });
    expect(!save.ok && save.status).toBe(404);
  });

  it("I2 'not mine' forgets the guest test on this browser without claiming it", async () => {
    await addUser("s2");
    const cookies = await finishedGuest();
    expect((await call(dismissSampleDefinition, {}, deps, { cookies, headers: as("s2") })).ok).toBe(true);
    expect(cookies.values.has(SAMPLE_COOKIE)).toBe(false);
    expect((await MockAttemptModel.findOne().lean())?.userId).toBeNull();
    expect(await LeadModel.countDocuments()).toBe(0);
  });

  it("I3 a student who started signed in still creates a lead, once", async () => {
    await addUser("s1");
    const headers = as("s1");
    await call(startSampleDefinition, { turnstileToken: "ok-token" }, deps, { cookies: createMemoryCookieJar(), headers });
    await call(submitSampleDefinition, {}, deps, { cookies: createMemoryCookieJar(), headers });
    await call(submitSampleDefinition, {}, deps, { cookies: createMemoryCookieJar(), headers });
    expect(await LeadModel.countDocuments({ email: "s1@example.com", source: "ielts_sample" })).toBe(1);
    expect(await LeadActivityModel.countDocuments({ type: "sample_completed" })).toBe(1);
  });

  it("I4 no lead for an under-18 still waiting for guardian consent", async () => {
    await addUser("minor", "student", "pending_guardian_consent");
    expect((await claim(await finishedGuest(), "minor")).ok).toBe(true);
    expect(await LeadModel.countDocuments()).toBe(0);
  });

  it("I5 a save landing during submit is counted in the score", async () => {
    const cookies = createMemoryCookieJar();
    await call(startSampleDefinition, { turnstileToken: "ok-token" }, deps, { cookies });
    const original = MockAttemptModel.findOneAndUpdate.bind(MockAttemptModel);
    let injected = false;
    const spy = vi.spyOn(MockAttemptModel, "findOneAndUpdate").mockImplementation(((...args: Parameters<typeof original>) => {
      if (injected) return original(...args);
      injected = true;
      return {
        then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
          MockAttemptModel.updateOne({ status: "in_progress" }, { $push: { answers: { itemId: itemIds[0], value: "True", seq: 1 } }, $inc: { answersRev: 1 } })
            .then(() => original(...args))
            .then(resolve, reject),
      };
    }) as never);
    const outcome = await call(submitSampleDefinition, {}, deps, { cookies });
    spy.mockRestore();
    expect(outcome.ok && outcome.data.correct).toBe(1);
  });

  it("staff accounts claim without creating a lead", async () => {
    await addUser("a1", "admin");
    expect((await claim(await finishedGuest(), "a1", "admin")).ok).toBe(true);
    expect(await LeadModel.countDocuments()).toBe(0);
  });

  it("cleanup deletes only unclaimed attempts past 30 days", async () => {
    await addUser("s1");
    await claim(await finishedGuest(), "s1");
    await finishedGuest();
    clockState.now = new Date(START.getTime() + 29 * 86_400_000);
    await finishedGuest();
    clockState.now = new Date(START.getTime() + 30 * 86_400_000 + 1000);
    const outcome = await call(sampleCleanupJobDefinition, {}, deps, { headers: JOB });
    expect(outcome.ok && outcome.data.deleted).toBe(1);
    expect(await MockAttemptModel.countDocuments()).toBe(2);
    expect(await MockAttemptModel.countDocuments({ userId: "s1" })).toBe(1);
  });

  it("cleanup needs the job secret and is safe to repeat", async () => {
    const refused = await call(sampleCleanupJobDefinition, {}, deps);
    expect(!refused.ok && refused.status).toBe(401);
    await finishedGuest();
    clockState.now = new Date(START.getTime() + 31 * 86_400_000);
    const first = await call(sampleCleanupJobDefinition, {}, deps, { headers: JOB });
    const second = await call(sampleCleanupJobDefinition, {}, deps, { headers: JOB });
    expect(first.ok && first.data.deleted).toBe(1);
    expect(second.ok && second.data.deleted).toBe(0);
  });
});
