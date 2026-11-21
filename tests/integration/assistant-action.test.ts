import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ASSISTANT_DEVICE_COOKIE } from "@/features/knowledge-base/constants/assistant.constants";
import { askAssistantDefinition } from "@/features/knowledge-base/server/assistant-action";
import { KbChunkModel } from "@/features/knowledge-base/server/kb-chunk.model";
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
    for (let index = 0; index < 9; index += 1) expect((await ask(cookies)).ok).toBe(true);
    const blocked = await ask(cookies);
    expect(!blocked.ok && blocked.status).toBe(429);
    expect(!blocked.ok && blocked.error.code).toBe("DAILY_LIMIT_REACHED");
    expect(!blocked.ok && blocked.error.message).toMatch(/free account/i);
    expect(completeJson).toHaveBeenCalledTimes(10);
  });

  it("KB-05 students get 30", async () => {
    for (let index = 0; index < 30; index += 1) expect((await ask(createMemoryCookieJar(), { headers: student })).ok).toBe(true);
    const blocked = await ask(createMemoryCookieJar(), { headers: student });
    expect(!blocked.ok && blocked.status).toBe(429);
    expect(!blocked.ok && blocked.error.message).not.toMatch(/free account/i);
  });

  it("KB-05 parallel requests can't pass the limit", async () => {
    const results = await Promise.all(Array.from({ length: 36 }, () => ask(createMemoryCookieJar(), { headers: student })));
    expect(results.filter((result) => result.ok)).toHaveLength(30);
  });

  it("students sharing one IP have separate limits", async () => {
    const ip = "198.51.100.9";
    for (let index = 0; index < 30; index += 1) await ask(createMemoryCookieJar(), { headers: student, ip });
    expect((await ask(createMemoryCookieJar(), { headers: { "x-test-user": "student-2", "x-test-role": "student" }, ip })).ok).toBe(true);
  });

  it("KB-05 rejects 2,001 characters", async () => {
    const outcome = await ask(createMemoryCookieJar(), { headers: student, message: "x".repeat(2001) });
    expect(!outcome.ok && outcome.status).toBe(400);
  });

  it("the IP ceiling holds", async () => {
    const ip = "198.51.100.10";
    deps = { ...deps };
    for (let index = 0; index < 500; index += 1) await call({ ...askAssistantDefinition, handler: async () => ({ status: "unknown" as const, answer: "", citations: [], remaining: 0 }) }, { message: "x", earlierQuestions: [] }, deps, { ip });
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

  it("a question with no matching content doesn't use the site allowance", async () => {
    deps = { ...deps, env: { ...deps.env, aiDailyMessageCap: 1 } };
    await ask(createMemoryCookieJar(), { headers: student, message: "unmatchedword" });
    const matched = await ask(createMemoryCookieJar(), { headers: student });
    expect(matched.ok && matched.data.status).toBe("answered");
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
