import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { LeadActivityModel, LeadModel } from "@/features/leads/server/lead.model";
import { SAMPLE_COOKIE, SAMPLE_FORM_KEY } from "@/features/mock-tests/constants/mock.constants";
import { MockAttemptModel, MockFormModel, MockItemModel } from "@/features/mock-tests/server/mock.model";
import { saveSampleAnswersDefinition, startSampleDefinition, submitSampleDefinition } from "@/features/mock-tests/server/sample-attempts";
import { claimSampleDefinition } from "@/features/mock-tests/server/sample-claim";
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

  async function addUser(id: string, role: Role = "student") {
    await UserModel.create({ _id: id, name: "Fake Student", email: `${id}@example.com`, emailVerified: true, role, status: "active", dateOfBirth: "2000-01-15", createdAt: START, updatedAt: START });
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
    expect(outcome.ok && outcome.data.score.correct).toBe(1);
    expect(outcome.ok && outcome.data.questions[0]).toMatchObject({ yourAnswer: "True", correct: true, correctAnswer: "True", explanation: "Fake explanation 1" });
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

  it("refuses an attempt that is still running, and another browser's attempt", async () => {
    await addUser("s1");
    const running = createMemoryCookieJar();
    await call(startSampleDefinition, { turnstileToken: "ok-token" }, deps, { cookies: running });
    const unfinished = await claim(running, "s1");
    expect(!unfinished.ok && unfinished.error.code).toBe("INVALID_STATE");
    const stranger = await claim(createMemoryCookieJar({ [SAMPLE_COOKIE]: "guessed" }), "s1");
    expect(!stranger.ok && stranger.status).toBe(404);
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
