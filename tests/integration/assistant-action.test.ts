import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ASSISTANT_DEVICE_COOKIE } from "@/features/knowledge-base/constants/assistant.constants";
import { askAssistantDefinition } from "@/features/knowledge-base/server/assistant-action";
import { KbChunkModel } from "@/features/knowledge-base/server/kb-chunk.model";
import { AiInvalidOutputError, AiUnavailableError } from "@/lib/ai/ai-errors";
import type { AiGateway } from "@/lib/ai/gateway";
import { createMemoryCookieJar } from "@/lib/http/cookie-jar";
import type { ServerDeps } from "@/lib/server-deps";

import { call, clockState, leadDeps, stubTurnstile } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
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

const student = { "x-test-user": "student-1", "x-test-role": "student" };
const SECRET_QUESTION = "zebrafunding private-question-marker";

describe("assistant action (KB-05)", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;
  let completeJson: ReturnType<typeof vi.fn>;
  let run = 0;
  const nextMinute = () => {
    clockState.now = new Date(clockState.now.getTime() + 60_000);
  };

  const ask = (cookies = createMemoryCookieJar(), options: { headers?: Record<string, string>; ip?: string; token?: string; message?: string } = {}) =>
    call(
      askAssistantDefinition,
      { message: options.message ?? SECRET_QUESTION, earlierQuestions: [], ...(options.token ? { turnstileToken: options.token } : {}) },
      deps,
      { cookies, headers: options.headers ?? {}, ip: options.ip ?? "198.51.100.5" },
    );

  beforeAll(async () => {
    db = await startTestDb();
    await KbChunkModel.init();
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.stop();
  });
  beforeEach(async () => {
    run += 1;
    // A new day for every test, so counters never carry over.
    clockState.now = new Date(Date.UTC(2027, 0, run, 9));
    stubTurnstile();
    completeJson = vi.fn(async () => ({ status: "answered", answer: "Fake answer.", citedSourceIds: ["S1"] }));
    deps = { ...leadDeps(db.uri), ai: { completeJson } as unknown as AiGateway };
    await KbChunkModel.deleteMany({});
    await KbChunkModel.create({ articleId: "a1", title: "Fake guide", href: "/guides/fake", section: "Intro", text: "Fake zebrafunding text.", reviewDate: "2099-01-01" });
  });

  it("KB-06: the signed-in page saves chats encrypted; the public page and guests never save", async () => {
    const save = (extra: Record<string, unknown>, headers: Record<string, string>, token?: string) =>
      call(askAssistantDefinition, { message: SECRET_QUESTION, earlierQuestions: [], ...extra, ...(token ? { turnstileToken: token } : {}) }, deps, { cookies: createMemoryCookieJar(), headers, ip: "198.51.100.40" });
    const conversations = () => mongoose.connection.collection("assistantConversations");
    await conversations().deleteMany({});
    const first = await save({ save: true }, student);
    const conversationId = first.ok ? first.data.conversationId : null;
    expect(conversationId).toMatch(/^[0-9a-f-]{36}$/);
    const second = await save({ save: true, conversationId }, student);
    expect(second.ok && second.data.conversationId).toBe(conversationId);
    const stored = await conversations().findOne({});
    expect(stored?.turns).toHaveLength(2);
    // Encrypted at rest: the raw document never holds the question in plain text.
    expect(JSON.stringify(stored)).not.toContain("private-question-marker");
    expect((await save({}, student)).ok).toBe(true);
    expect((await save({ save: true }, {}, "ok-token")).ok).toBe(true);
    expect(await conversations().countDocuments({})).toBe(1);
    // Someone else's conversation id starts a new conversation instead of writing into it.
    const other = await save({ save: true, conversationId }, { "x-test-user": "student-2", "x-test-role": "student" });
    expect(other.ok && other.data.conversationId).not.toBe(conversationId);
  });

  it("a guest's first message needs Turnstile, later ones don't", async () => {
    const cookies = createMemoryCookieJar();
    const refused = await ask(cookies);
    expect(!refused.ok && refused.error.code).toBe("VALIDATION_FAILED");
    expect(completeJson).not.toHaveBeenCalled();
    expect((await ask(cookies, { token: "ok-token" })).ok).toBe(true);
    const later = await ask(cookies);
    expect(later.ok && later.data).toMatchObject({ status: "answered", remaining: 8 });
  });

  it("a forged device cookie is refused", async () => {
    const forged = createMemoryCookieJar({ [ASSISTANT_DEVICE_COOKIE]: "01a1fcf5-c4ce-738b-8b05-0c068215dc16.forged" });
    const outcome = await ask(forged);
    expect(!outcome.ok && outcome.error.code).toBe("VALIDATION_FAILED");
  });

  it("KB-05 the 11th guest message returns 429 with a sign-up prompt", async () => {
    const cookies = createMemoryCookieJar();
    await ask(cookies, { token: "ok-token" });
    for (let index = 0; index < 9; index += 1) {
      nextMinute();
      expect((await ask(cookies)).ok).toBe(true);
    }
    nextMinute();
    const blocked = await ask(cookies);
    expect(!blocked.ok && blocked.status).toBe(429);
    expect(!blocked.ok && blocked.error.code).toBe("DAILY_LIMIT_REACHED");
    expect(!blocked.ok && blocked.error.message).toMatch(/free account/i);
    expect(completeJson).toHaveBeenCalledTimes(10);
  });

  it("KB-05 students get 30", async () => {
    for (let index = 0; index < 30; index += 1) {
      nextMinute();
      expect((await ask(createMemoryCookieJar(), { headers: student })).ok).toBe(true);
    }
    nextMinute();
    const blocked = await ask(createMemoryCookieJar(), { headers: student });
    expect(!blocked.ok && blocked.status).toBe(429);
    expect(!blocked.ok && blocked.error.message).not.toMatch(/free account/i);
  });

  it("KB-05 parallel requests can't pass the limit", async () => {
    for (let index = 0; index < 29; index += 1) {
      nextMinute();
      await ask(createMemoryCookieJar(), { headers: student });
    }
    nextMinute();
    const results = await Promise.all(Array.from({ length: 3 }, () => ask(createMemoryCookieJar(), { headers: student })));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(completeJson).toHaveBeenCalledTimes(30);
  });

  it("students sharing one IP have separate limits", async () => {
    const ip = "198.51.100.9";
    for (let index = 0; index < 30; index += 1) {
      nextMinute();
      await ask(createMemoryCookieJar(), { headers: student, ip });
    }
    expect((await ask(createMemoryCookieJar(), { headers: { "x-test-user": "student-2", "x-test-role": "student" }, ip })).ok).toBe(true);
  });

  it("KB-05 rejects 2,001 characters", async () => {
    const outcome = await ask(createMemoryCookieJar(), { headers: student, message: "x".repeat(2001) });
    expect(!outcome.ok && outcome.status).toBe(400);
  });

  it("the IP ceiling holds", async () => {
    const ip = "198.51.100.10";
    deps = { ...deps };
    for (let index = 0; index < 500; index += 1) await call({ ...askAssistantDefinition, handler: async () => ({ status: "unknown" as const, answer: "", citations: [], remaining: 0, conversationId: null }) }, { message: "x", earlierQuestions: [] }, deps, { ip });
    const blocked = await ask(createMemoryCookieJar(), { headers: student, ip });
    expect(!blocked.ok && blocked.status).toBe(429);
  }, 60_000);

  it("the site-wide stop offers a counsellor and makes no model call", async () => {
    deps = { ...deps, env: { ...deps.env, aiDailyMessageCap: 2 } };
    expect((await ask(createMemoryCookieJar(), { headers: student })).ok).toBe(true);
    expect((await ask(createMemoryCookieJar(), { headers: student })).ok).toBe(true);
    const stopped = await ask(createMemoryCookieJar(), { headers: student });
    expect(stopped.ok && stopped.data.status).toBe("unavailable");
    expect(stopped.ok && stopped.data.answer).toContain("counsellor");
    expect(completeJson).toHaveBeenCalledTimes(2);
  });

  it("KB-05 a general answer (no matching guide) is labelled and still counts against every limit", async () => {
    deps = { ...deps, env: { ...deps.env, aiDailyMessageCap: 1 } };
    completeJson.mockImplementation(async () => ({ status: "general", answer: "Fake general answer.", citedSourceIds: [] }));
    const general = await ask(createMemoryCookieJar(), { headers: student, message: "unmatchedword" });
    expect(general.ok && general.data).toMatchObject({ status: "general", citations: [], remaining: 29 });
    nextMinute();
    const stopped = await ask(createMemoryCookieJar(), { headers: student, message: "unmatchedword" });
    expect(stopped.ok && stopped.data.status).toBe("unavailable");
    expect(completeJson).toHaveBeenCalledTimes(1);
  });

  it("KB-05 a guest's general question still needs the Turnstile check", async () => {
    completeJson.mockImplementation(async () => ({ status: "general", answer: "Fake general answer.", citedSourceIds: [] }));
    const refused = await ask(createMemoryCookieJar(), { message: "unmatchedword" });
    expect(!refused.ok && refused.error.code).toBe("VALIDATION_FAILED");
    expect(completeJson).not.toHaveBeenCalled();
  });

  it("I1 one device can't fire a burst into the model", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => ask(createMemoryCookieJar(), { headers: student })));
    expect(results.filter((result) => result.ok)).toHaveLength(3);
    const blocked = results.find((result) => !result.ok);
    expect(blocked && !blocked.ok && blocked.error.code).toBe("RATE_LIMITED");
    expect(completeJson).toHaveBeenCalledTimes(3);
  });

  it("I1 one IP can't use the whole site allowance", async () => {
    const ip = "198.51.100.44";
    deps = { ...deps, env: { ...deps.env, aiDailyMessageCap: 1000 } };
    for (let index = 0; index < 60; index += 1) {
      const headers = { "x-test-user": `student-${index}`, "x-test-role": "student" };
      expect((await ask(createMemoryCookieJar(), { headers, ip })).ok).toBe(true);
    }
    const stopped = await ask(createMemoryCookieJar(), { headers: { "x-test-user": "student-last", "x-test-role": "student" }, ip });
    expect(stopped.ok && stopped.data.status).toBe("unavailable");
    expect(completeJson).toHaveBeenCalledTimes(60);
  }, 60_000);

  it("I2 the site cap counts a regenerated answer", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    deps = { ...deps, env: { ...deps.env, aiDailyMessageCap: 1 } };
    completeJson.mockImplementationOnce(async () => Promise.reject(new AiInvalidOutputError()));
    const outcome = await ask(createMemoryCookieJar(), { headers: student });
    expect(outcome.ok && outcome.data.status).toBe("unavailable");
    expect(completeJson).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it("I3 an outage doesn't use up a guest's questions", async () => {
    completeJson.mockImplementation(async () => Promise.reject(new AiUnavailableError("status 429")));
    const cookies = createMemoryCookieJar();
    await ask(cookies, { token: "ok-token" });
    for (let index = 0; index < 12; index += 1) {
      nextMinute();
      const outcome = await ask(cookies);
      expect(outcome.ok && outcome.data.status).toBe("unavailable");
    }
    completeJson.mockImplementation(async () => ({ status: "answered", answer: "Fake answer.", citedSourceIds: ["S1"] }));
    nextMinute();
    const recovered = await ask(cookies);
    expect(recovered.ok && recovered.data).toMatchObject({ status: "answered", remaining: 9 });
  });

  it("I3 the site stop doesn't use up a student's questions", async () => {
    deps = { ...deps, env: { ...deps.env, aiDailyMessageCap: 0 } };
    for (let index = 0; index < 31; index += 1) {
      nextMinute();
      const outcome = await ask(createMemoryCookieJar(), { headers: student });
      expect(outcome.ok && outcome.data.status).toBe("unavailable");
    }
  });

  it("no chat text is written to the database", async () => {
    await ask(createMemoryCookieJar(), { headers: student });
    const collections = await mongoose.connection.db!.listCollections().toArray();
    for (const { name } of collections) {
      const rows = await mongoose.connection.db!.collection(name).find().toArray();
      expect(JSON.stringify(rows)).not.toContain("private-question-marker");
      expect(JSON.stringify(rows)).not.toContain("Fake answer.");
    }
  });
});
