import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MockAttemptModel, MockFormModel, MockItemModel } from "@/features/mock-tests/server/mock.model";
import { getSampleAttemptView } from "@/features/mock-tests/server/sample-attempts";
import { findLivePublicForm } from "@/features/mock-tests/server/sample-reads";
import { saveSampleAnswersDefinition, startSampleDefinition, submitSampleDefinition } from "@/features/mock-tests/server/sample-attempts";
import { SAMPLE_COOKIE, SAMPLE_FORM_KEY } from "@/features/mock-tests/constants/mock.constants";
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
const FORBIDDEN = ["accepted", "answerKey", "explanation", "difficulty", "tags", "Fake explanation"];

function expectNoAnswerData(value: unknown) {
  const json = JSON.stringify(value);
  for (const word of FORBIDDEN) expect(json).not.toContain(word);
}

describe("IELTS sample", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;
  let itemIds: string[];

  async function seedForm() {
    const file = fakeFormFile();
    const items = await MockItemModel.create(file.items.map((item) => ({ ...item, version: 1 })));
    itemIds = items.map((item) => item._id);
    return MockFormModel.create({ formKey: SAMPLE_FORM_KEY, version: 1, status: "live", title: file.title, passage: file.passage, itemIds, contentHash: "fake" });
  }
  const start = (cookies = createMemoryCookieJar(), headers: Record<string, string> = {}, turnstileToken = "ok-token") =>
    call(startSampleDefinition, { turnstileToken }, deps, { cookies, headers });
  const save = (cookies: ReturnType<typeof createMemoryCookieJar>, answers: { itemId: string; value: string; seq: number }[]) =>
    call(saveSampleAnswersDefinition, { answers }, deps, { cookies });
  const submit = (cookies: ReturnType<typeof createMemoryCookieJar>) => call(submitSampleDefinition, {}, deps, { cookies });

  beforeAll(async () => {
    db = await startTestDb();
    deps = leadDeps(db.uri);
    await Promise.all([MockAttemptModel.init(), MockFormModel.init(), MockItemModel.init()]);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.stop();
  });
  beforeEach(async () => {
    clockState.now = START;
    stubTurnstile();
    await Promise.all([MockAttemptModel.deleteMany({}), MockFormModel.deleteMany({}), MockItemModel.deleteMany({}), db.clearRateLimits?.()]);
  });

  describe("taking the test", () => {
    it("start with no live form returns NOT_FOUND", async () => {
      const outcome = await start();
      expect(!outcome.ok && outcome.status).toBe(404);
    });

    it("start needs a passed security check", async () => {
      await seedForm();
      const outcome = await start(createMemoryCookieJar(), {}, "bad-token");
      expect(!outcome.ok && outcome.error.code).toBe("VALIDATION_FAILED");
      expect(await MockAttemptModel.countDocuments()).toBe(0);
    });

    it("stores only a hash of the guest's token", async () => {
      await seedForm();
      const cookies = createMemoryCookieJar();
      await start(cookies);
      const token = cookies.values.get(SAMPLE_COOKIE);
      const attempt = await MockAttemptModel.findOne().lean();
      expect(token).toBeTruthy();
      expect(attempt?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(attempt)).not.toContain(token);
    });

    it("MOCK-02 no response contains answer data", async () => {
      await seedForm();
      const cookies = createMemoryCookieJar();
      expectNoAnswerData(await findLivePublicForm());
      expectNoAnswerData(await start(cookies));
      expectNoAnswerData(await save(cookies, [{ itemId: itemIds[0]!, value: "True", seq: 1 }]));
      expectNoAnswerData(await getSampleAttemptView(cookies, null, deps));
      expectNoAnswerData(await submit(cookies));
      expectNoAnswerData(await getSampleAttemptView(cookies, null, deps));
    });

    it("MOCK-03 rejects a save after deadline plus grace", async () => {
      await seedForm();
      const cookies = createMemoryCookieJar();
      await start(cookies);
      clockState.now = new Date(START.getTime() + 20 * 60_000 + 4_000);
      expect((await save(cookies, [{ itemId: itemIds[0]!, value: "True", seq: 1 }])).ok).toBe(true);
      clockState.now = new Date(START.getTime() + 20 * 60_000 + 10_000);
      const late = await save(cookies, [{ itemId: itemIds[1]!, value: "True", seq: 2 }]);
      expect(!late.ok && late.error.code).toBe("SECTION_CLOSED");
      expect(!late.ok && late.status).toBe(409);
      const attempt = await MockAttemptModel.findOne().lean();
      expect(attempt?.answers).toHaveLength(1);
    });

    it("MOCK-04 keeps the newest answer when saves arrive out of order", async () => {
      await seedForm();
      const cookies = createMemoryCookieJar();
      await start(cookies);
      await save(cookies, [{ itemId: itemIds[0]!, value: "False", seq: 5 }]);
      await save(cookies, [{ itemId: itemIds[0]!, value: "True", seq: 4 }]);
      const attempt = await MockAttemptModel.findOne().lean();
      expect(attempt?.answers).toEqual([{ itemId: itemIds[0], value: "False", seq: 5 }]);
    });

    it("refuses a question from outside the form", async () => {
      await seedForm();
      const cookies = createMemoryCookieJar();
      await start(cookies);
      const outcome = await save(cookies, [{ itemId: "01a1fcf5-c4ce-738b-8b05-0c068215dc16", value: "True", seq: 1 }]);
      expect(!outcome.ok && outcome.error.code).toBe("VALIDATION_FAILED");
    });

    it("MOCK-04 resumes with saved answers and the original deadline", async () => {
      await seedForm();
      const cookies = createMemoryCookieJar();
      const first = await start(cookies);
      await save(cookies, [{ itemId: itemIds[2]!, value: "True", seq: 1 }]);
      clockState.now = new Date(START.getTime() + 5 * 60_000);
      const again = await start(cookies, {}, "bad-token");
      expect(again.ok && first.ok && again.data.deadlineAt).toBe(first.ok && first.data.deadlineAt);
      const view = await getSampleAttemptView(cookies, null, deps);
      expect(view?.status === "in_progress" && view.answers[itemIds[2]!]).toEqual({ value: "True", seq: 1 });
      expect(await MockAttemptModel.countDocuments()).toBe(1);
    });

    it("expired attempt auto-submits on read", async () => {
      await seedForm();
      const cookies = createMemoryCookieJar();
      await start(cookies);
      await save(cookies, [{ itemId: itemIds[0]!, value: "true", seq: 1 }]);
      clockState.now = new Date(START.getTime() + 21 * 60_000);
      const view = await getSampleAttemptView(cookies, null, deps);
      expect(view?.status === "submitted" && view.score.correct).toBe(1);
    });

    it("MOCK-08 parallel starts by one account create one attempt", async () => {
      await seedForm();
      const results = await Promise.all(Array.from({ length: 5 }, () => start(createMemoryCookieJar(), as("student-1"))));
      expect(results.every((result) => result.ok)).toBe(true);
      expect(await MockAttemptModel.countDocuments({ userId: "student-1" })).toBe(1);
    });

    it("repeat submit returns the same score", async () => {
      await seedForm();
      const cookies = createMemoryCookieJar();
      await start(cookies);
      await save(cookies, [{ itemId: itemIds[0]!, value: "True", seq: 1 }]);
      const first = await submit(cookies);
      clockState.now = new Date(START.getTime() + 60_000);
      const second = await submit(cookies);
      expect(first.ok && first.data.correct).toBe(1);
      expect(second.ok && second.data).toEqual(first.ok && first.data);
      expect((await MockAttemptModel.findOne().lean())?.submittedAt).toEqual(START);
    });

    it("a wrong cookie gets NOT_FOUND", async () => {
      await seedForm();
      await start(createMemoryCookieJar());
      const stranger = createMemoryCookieJar({ [SAMPLE_COOKIE]: "guessed-token" });
      const outcome = await save(stranger, [{ itemId: itemIds[0]!, value: "True", seq: 1 }]);
      expect(!outcome.ok && outcome.status).toBe(404);
      expect(!(await submit(stranger)).ok).toBe(true);
    });
  });
});
