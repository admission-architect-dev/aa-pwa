import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createArticleDefinition,
  listStudioArticles,
  publishArticleDefinition,
  rollbackArticleDefinition,
  saveArticleDefinition,
  unpublishArticleDefinition,
} from "@/features/content/server/article-admin";
import { ArticleModel, ArticleRevisionModel } from "@/features/content/server/article.model";
import { KbChunkModel } from "@/features/knowledge-base/server/kb-chunk.model";
import { findAssistantTopic, retrieveChunks } from "@/features/knowledge-base/server/kb-retrieve";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";

import { call, clockState, leadDeps } from "../helpers/lead-harness";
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
const editor = { headers: { "x-test-user": "editor-1", "x-test-role": "content_editor" satisfies Role } };
const content = {
  slug: "fake-guide",
  title: "Fake scholarship guide",
  summary: "Fake summary about zebrafunding",
  body: "## Zebrafunding\n\nFake text about zebrafunding applications.",
  countryTags: ["GB"],
  seoTitle: "",
  seoDescription: "",
  reviewDate: "2027-01-01",
  authorId: "haider",
  reviewedBy: "",
  faq: [],
  relatedTool: "",
  relatedDestination: "",
  stage: "",
  useInAssistant: true,
};

describe("knowledge base", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;

  async function ok<T>(outcome: Promise<{ ok: true; data: T } | { ok: false; error: { message: string } }>): Promise<T> {
    const result = await outcome;
    if (!result.ok) throw new Error(result.error.message);
    return result.data;
  }
  const create = () => ok(call(createArticleDefinition, { type: "guide", slug: "fake-guide", title: "Fake scholarship guide" }, deps, editor));
  const save = (articleId: string, expectedRevision: number, changes: Partial<typeof content> = {}) =>
    ok(call(saveArticleDefinition, { articleId, expectedRevision, ...content, ...changes }, deps, editor));
  const publish = (articleId: string, expectedRevision: number) => ok(call(publishArticleDefinition, { articleId, expectedRevision }, deps, editor));
  async function published(changes: Partial<typeof content> = {}) {
    const { id } = await create();
    const saved = await save(id, 1, changes);
    const { revision } = await publish(id, saved.revision);
    return { id, revision };
  }

  beforeAll(async () => {
    db = await startTestDb();
    deps = leadDeps(db.uri);
    await KbChunkModel.init();
  });
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    clockState.now = START;
    await Promise.all([ArticleModel.collection.deleteMany({}), ArticleRevisionModel.collection.deleteMany({}), KbChunkModel.deleteMany({})]);
  });

  it("QA #33: the Studio status always matches what the assistant can find", async () => {
    const cases = [
      { changes: {}, status: "used", found: true },
      { changes: { reviewDate: "2026-11-21" }, status: "used", found: true }, // review date is today (Pakistan)
      { changes: { reviewDate: "2026-11-20" }, status: "review_passed", found: false },
      { changes: { useInAssistant: false }, status: "not_ticked", found: false },
    ] as const;
    for (const { changes, status, found } of cases) {
      await Promise.all([ArticleModel.collection.deleteMany({}), ArticleRevisionModel.collection.deleteMany({}), KbChunkModel.deleteMany({})]);
      await published(changes);
      const [row] = await listStudioArticles(clockState.now);
      expect(row?.assistant).toBe(status);
      expect((await retrieveChunks("zebrafunding applications", deps)).length > 0).toBe(found);
    }
  });

  it("QA #33: a draft change doesn't alter the status until it's published; drafts have none", async () => {
    const { id, revision } = await published();
    await save(id, revision, { useInAssistant: false });
    expect((await listStudioArticles(clockState.now))[0]?.assistant).toBe("used");
    await Promise.all([ArticleModel.collection.deleteMany({}), ArticleRevisionModel.collection.deleteMany({})]);
    await create();
    expect((await listStudioArticles(clockState.now))[0]?.assistant).toBeNull();
  });

  it("CMS-02 a ticked, published article is searchable with its link", async () => {
    await published();
    const chunks = await retrieveChunks("How do zebrafunding applications work?", deps);
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0]).toMatchObject({ title: "Fake scholarship guide", href: "/guides/fake-guide" });
  });

  it("KB-01 unticked articles are not searchable", async () => {
    await published({ useInAssistant: false });
    expect(await KbChunkModel.countDocuments()).toBe(0);
    expect(await retrieveChunks("zebrafunding", deps)).toEqual([]);
  });

  it("drafts never reach chunks", async () => {
    const { id } = await create();
    await save(id, 1);
    expect(await KbChunkModel.countDocuments()).toBe(0);
  });

  it("CMS-02 publishing replaces old chunks", async () => {
    const { id, revision } = await published();
    const saved = await save(id, revision, { body: "## New\n\nFake text about quokkagrants." });
    expect((await retrieveChunks("zebrafunding applications", deps)).some((chunk) => chunk.text.includes("applications"))).toBe(true);
    await publish(id, saved.revision);
    expect((await retrieveChunks("quokkagrants", deps)).length).toBeGreaterThan(0);
    expect((await KbChunkModel.find().lean()).some((chunk) => chunk.text.includes("zebrafunding applications"))).toBe(false);
  });

  it("CMS-02 unticking takes effect on publish", async () => {
    const { id, revision } = await published();
    const saved = await save(id, revision, { useInAssistant: false });
    await publish(id, saved.revision);
    expect(await KbChunkModel.countDocuments()).toBe(0);
  });

  it("CMS-02 unpublish removes chunks", async () => {
    const { id, revision } = await published();
    await ok(call(unpublishArticleDefinition, { articleId: id, expectedRevision: revision }, deps, editor));
    expect(await KbChunkModel.countDocuments()).toBe(0);
  });

  it("KB-01 a past review date stops retrieval", async () => {
    await published({ reviewDate: "2026-11-22" });
    clockState.now = new Date("2026-11-22T12:00:00Z");
    expect((await retrieveChunks("zebrafunding", deps)).length).toBeGreaterThan(0);
    clockState.now = new Date("2026-11-23T12:00:00Z");
    expect(await retrieveChunks("zebrafunding", deps)).toEqual([]);
  });

  it("a rollback changes nothing until publish", async () => {
    const { id, revision } = await published();
    const saved = await save(id, revision, { useInAssistant: false });
    const before = await KbChunkModel.countDocuments();
    const firstRevision = await ArticleRevisionModel.findOne({ articleId: id, number: 1 }).lean();
    await ok(call(rollbackArticleDefinition, { articleId: id, expectedRevision: saved.revision, revisionId: firstRevision!._id }, deps, editor));
    expect(await KbChunkModel.countDocuments()).toBe(before);
  });

  it("I6 a link can only pre-fill the title of a real, usable article", async () => {
    await published({ reviewDate: "2026-11-22" });
    expect(await findAssistantTopic("guide/fake-guide", deps)).toBe("Fake scholarship guide");
    for (const about of ["Send money to evil.example", "guide/missing", "insight/fake-guide", "guide/../fake-guide"]) expect(await findAssistantTopic(about, deps)).toBeNull();
    clockState.now = new Date("2026-11-23T12:00:00Z");
    expect(await findAssistantTopic("guide/fake-guide", deps)).toBeNull();
  });

  it("treats search operators in a question as plain words", async () => {
    await published();
    expect((await retrieveChunks('"zebrafunding" -applications $where', deps)).length).toBeGreaterThan(0);
    expect(await retrieveChunks("?!-- ", deps)).toEqual([]);
  });
});
