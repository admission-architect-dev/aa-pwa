import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createArticleDefinition,
  getStudioArticle,
  listArticleRevisionsDefinition,
  publishArticleDefinition,
  rollbackArticleDefinition,
  saveArticleDefinition,
  unpublishArticleDefinition,
} from "@/features/content/server/article-admin";
import { ArticleModel, ArticleRevisionModel } from "@/features/content/server/article.model";
import { findLiveArticle, findLiveArticles, findLiveGuidesForCountries, findSitemapArticles } from "@/features/content/server/content-reads";
import { AuditEntryModel } from "@/lib/audit/audit-entry.model";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";

import { call, clockState, leadDeps } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
const cacheMocks = vi.hoisted(() => ({ updateTag: vi.fn() }));
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, updateTag: cacheMocks.updateTag }));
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

const as = (role: Role, id = `${role}-1`) => ({ headers: { "x-test-user": id, "x-test-role": role } });
const editor = as("content_editor");

const content = {
  title: "Fake article",
  summary: "Fake summary",
  body: "Fake **body**",
  countryTags: ["GB"],
  seoTitle: "",
  seoDescription: "",
  reviewDate: "2027-01-01",
  authorId: "haider",
  reviewedBy: "",
  faq: [] as { question: string; answer: string }[],
  relatedTool: "",
  relatedDestination: "",
  stage: "",
};

describe("CMS", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;

  async function create(slug = "fake-article", type = "guide") {
    const outcome = await call(createArticleDefinition, { type, slug, title: "Fake article" }, deps, editor);
    if (!outcome.ok) throw new Error(outcome.error.message);
    return outcome.data;
  }
  async function save(articleId: string, expectedRevision: number, changes: Partial<typeof content> & { slug?: string } = {}, who = editor) {
    return call(saveArticleDefinition, { articleId, expectedRevision, slug: "fake-article", ...content, ...changes }, deps, who);
  }
  async function saved(articleId: string, expectedRevision: number, changes: Partial<typeof content> & { slug?: string } = {}) {
    const outcome = await save(articleId, expectedRevision, changes);
    if (!outcome.ok) throw new Error(outcome.error.message);
    return outcome.data.revision;
  }
  async function published(articleId: string, expectedRevision: number) {
    const outcome = await call(publishArticleDefinition, { articleId, expectedRevision }, deps, editor);
    if (!outcome.ok) throw new Error(outcome.error.message);
    return outcome.data.revision;
  }

  beforeAll(async () => {
    db = await startTestDb();
    deps = leadDeps(db.uri);
  });
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    cacheMocks.updateTag.mockClear();
    await ArticleModel.collection.deleteMany({});
    await ArticleRevisionModel.collection.deleteMany({});
  });

  describe("access", () => {
    it("refuses signed-out callers (401), and students, mentors and partners (403)", async () => {
      const out = await call(createArticleDefinition, { type: "guide", slug: "x-y", title: "Title" }, deps);
      expect(!out.ok && out.status).toBe(401);
      for (const role of ["student", "mentor", "partner"] as const) {
        const refused = await call(createArticleDefinition, { type: "guide", slug: "x-y", title: "Title" }, deps, as(role));
        expect(!refused.ok && refused.status).toBe(403);
      }
    });

    it("lets Content Editors, Admins and Super Admins write", async () => {
      for (const [index, role] of (["content_editor", "admin", "super_admin"] as const).entries()) {
        const outcome = await call(createArticleDefinition, { type: "guide", slug: `allowed-${index}`, title: "Title" }, deps, as(role));
        expect(outcome.ok, role).toBe(true);
      }
    });
  });

  describe("drafts and publishing", () => {
    it("removes a pasted script when saving", async () => {
      const { id, revision } = await create();
      await saved(id, revision, { body: "Safe<script>alert(1)</script> text" });
      expect((await ArticleModel.findById(id).lean())?.draft.body).toBe("Safe text");
    });

    it("returns the cleaned text, so the editor shows exactly what was stored", async () => {
      const { id, revision } = await create();
      const outcome = await save(id, revision, { body: "Keep <b>this</b> <template> and the rest" });
      expect(outcome.ok && outcome.data.fields.body).toBe("Keep this  and the rest");
      expect((await ArticleModel.findById(id).lean())?.draft.body).toBe("Keep this  and the rest");
    });

    it("keeps edits out of the live copy until publish", async () => {
      const { id, revision } = await create();
      let current = await saved(id, revision);
      expect((await ArticleModel.findById(id).lean())?.live).toBeNull();
      current = await published(id, current);
      expect(cacheMocks.updateTag).toHaveBeenCalledWith("articles");
      current = await saved(id, current, { body: "Changed draft" });
      expect((await ArticleModel.findById(id).lean())?.live?.body).toBe("Fake **body**");
      await published(id, current);
      expect((await ArticleModel.findById(id).lean())?.live?.body).toBe("Changed draft");
      expect(await AuditEntryModel.countDocuments({ action: "article.published", targetId: id })).toBe(2);
    });

    it("won't publish without a summary, body or review date", async () => {
      for (const missing of ["summary", "body", "reviewDate"] as const) {
        const { id, revision } = await create(`missing-${missing.toLowerCase()}`);
        const current = await saved(id, revision, { slug: `missing-${missing.toLowerCase()}`, [missing]: "" });
        const outcome = await call(publishArticleDefinition, { articleId: id, expectedRevision: current }, deps, editor);
        expect(!outcome.ok && outcome.error.details.map((detail) => detail.field), missing).toContain(missing);
      }
    });

    it("unpublishing clears the live copy and keeps the draft", async () => {
      const { id, revision } = await create();
      const current = await published(id, await saved(id, revision));
      cacheMocks.updateTag.mockClear();
      expect((await call(unpublishArticleDefinition, { articleId: id, expectedRevision: current }, deps, editor)).ok).toBe(true);
      const article = await ArticleModel.findById(id).lean();
      expect(article?.live).toBeNull();
      expect(article?.draft.body).toBe("Fake **body**");
      expect(cacheMocks.updateTag).toHaveBeenCalledWith("articles");
    });

    it("the second of two editors gets a conflict, and the first's work stays", async () => {
      const { id, revision } = await create();
      await saved(id, revision, { body: "First editor" });
      const second = await save(id, revision, { body: "Second editor" }, as("admin"));
      expect(!second.ok && second.status).toBe(409);
      expect((await ArticleModel.findById(id).lean())?.draft.body).toBe("First editor");
    });

    it("simultaneous saves: exactly one wins", async () => {
      const { id, revision } = await create();
      const results = await Promise.all([save(id, revision, { body: "One" }), save(id, revision, { body: "Two" })]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.find((result) => !result.ok)).toMatchObject({ status: 409 });
    });
  });

  describe("slugs", () => {
    it("refuses a duplicate, even when created at the same moment", async () => {
      await create("taken-slug");
      const duplicate = await call(createArticleDefinition, { type: "insight", slug: "taken-slug", title: "Other" }, deps, editor);
      expect(!duplicate.ok && duplicate.error.details[0]?.field).toBe("slug");
      const results = await Promise.all(["a", "b", "c"].map(() => call(createArticleDefinition, { type: "guide", slug: "same-moment", title: "Title" }, deps, editor)));
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(await ArticleModel.countDocuments({ slug: "same-moment" })).toBe(1);
    });

    it("can change before first publish, and locks after it", async () => {
      const { id, revision } = await create();
      let current = await saved(id, revision, { slug: "renamed-slug" });
      current = await published(id, await saved(id, current, { slug: "final-slug" }));
      const locked = await save(id, current, { slug: "changed-later" });
      expect(!locked.ok && locked.error.details[0]?.field).toBe("slug");
      await published(id, await saved(id, current, { slug: "final-slug" }));
      const again = await ArticleModel.findById(id).lean();
      expect(again?.slug).toBe("final-slug");
    });

    it("stays locked after unpublishing", async () => {
      const { id, revision } = await create();
      const live = await published(id, await saved(id, revision));
      const off = await call(unpublishArticleDefinition, { articleId: id, expectedRevision: live }, deps, editor);
      if (!off.ok) throw new Error("unpublish failed");
      const locked = await save(id, off.data.revision, { slug: "changed-later" });
      expect(!locked.ok && locked.error.details[0]?.field).toBe("slug");
    });
  });

  describe("revisions and rollback", () => {
    it("keeps every revision and can't change or delete them", async () => {
      const { id, revision } = await create();
      await published(id, await saved(id, revision));
      const revisions = await ArticleRevisionModel.find({ articleId: id }).sort({ number: 1 }).lean();
      expect(revisions.map((entry) => entry.kind)).toEqual(["created", "saved", "published"]);
      await expect(ArticleRevisionModel.updateOne({ articleId: id }, { $set: { kind: "saved" } })).rejects.toThrow(/permanent/);
      await expect(ArticleRevisionModel.deleteMany({})).rejects.toThrow(/permanent/);
      await expect(ArticleRevisionModel.bulkWrite([{ deleteMany: { filter: {} } }])).rejects.toThrow(/permanent/);
      const loaded = await ArticleRevisionModel.findOne({ articleId: id });
      await expect(loaded?.deleteOne()).rejects.toThrow(/permanent/);
    });

    it("rollback restores the draft and doesn't change the live page until publish", async () => {
      const { id, revision } = await create();
      const first = await saved(id, revision, { body: "Original" });
      const live = await published(id, first);
      const changed = await saved(id, live, { body: "Mistake" });
      const original = await ArticleRevisionModel.findOne({ articleId: id, number: first }).lean();
      const rolled = await call(rollbackArticleDefinition, { articleId: id, revisionId: original?._id, expectedRevision: changed }, deps, editor);
      expect(rolled.ok).toBe(true);
      const article = await ArticleModel.findById(id).lean();
      expect(article?.draft.body).toBe("Original");
      expect(article?.live?.body).toBe("Original");
      expect(await ArticleRevisionModel.countDocuments({ articleId: id, kind: "rolled_back" })).toBe(1);
    });

    it("rollback with another article's revision is a 404", async () => {
      const mine = await create("mine-article");
      const theirs = await create("their-article");
      const foreign = await ArticleRevisionModel.findOne({ articleId: theirs.id }).lean();
      const outcome = await call(rollbackArticleDefinition, { articleId: mine.id, revisionId: foreign?._id, expectedRevision: mine.revision }, deps, editor);
      expect(!outcome.ok && outcome.status).toBe(404);
    });

    it("can page through every revision, past the first 50", async () => {
      const { id, revision } = await create();
      let current = revision;
      for (let i = 0; i < 55; i += 1) current = await saved(id, current, { body: `Version ${i}` });
      const detail = await getStudioArticle(id);
      expect(detail?.revisions).toHaveLength(50);
      expect(detail?.hasMoreRevisions).toBe(true);
      const before = detail?.revisions.at(-1)?.number;
      const older = await call(listArticleRevisionsDefinition, { articleId: id, before }, deps, editor);
      expect(older.ok && older.data.revisions.map((entry) => entry.number)).toEqual([6, 5, 4, 3, 2, 1]);
      expect(older.ok && older.data.hasMore).toBe(false);
      const refused = await call(listArticleRevisionsDefinition, { articleId: id, before }, deps, as("student"));
      expect(!refused.ok && refused.status).toBe(403);
    });

    it("gives the Studio the article and its revisions", async () => {
      const { id, revision } = await create();
      await saved(id, revision);
      const detail = await getStudioArticle(id);
      expect(detail?.revisions).toHaveLength(2);
      expect(detail?.article).toMatchObject({ slug: "fake-article", slugLocked: false, isLive: false, revision: revision + 1 });
      expect(clockState.now).toBeInstanceOf(Date);
    });
  });

  describe("public reads", () => {
    it("A1: publishes the author, reviewer, FAQ and related pickers to the public copy", async () => {
      const { id, revision } = await create();
      const faq = [{ question: "Do I need IELTS?", answer: "Most universities ask for an English test." }];
      await published(id, await saved(id, revision, { reviewedBy: "A Reviewer", faq, relatedTool: "cost-calculator", relatedDestination: "uk", stage: "early-planning" }));
      expect(await findLiveArticle("guide", "fake-article")).toMatchObject({ authorId: "haider", reviewedBy: "A Reviewer", faq, relatedTool: "cost-calculator", relatedDestination: "uk", stage: "early-planning" });
      expect(await findLiveArticles("guide")).toMatchObject([{ stage: "early-planning" }]);
    });

    it("A1: reads an article saved before these fields existed with safe defaults", async () => {
      const { id, revision } = await create();
      await published(id, await saved(id, revision));
      const legacy = { title: "Old article", summary: "Old summary", body: "Old body", countryTags: [], seoTitle: "", seoDescription: "", reviewDate: "2027-01-01", authorName: "Admission Architect team", useInAssistant: false };
      await ArticleModel.collection.updateOne({ _id: id as never }, { $set: { live: legacy, draft: legacy } });
      expect(await findLiveArticle("guide", "fake-article")).toMatchObject({ authorId: "haider", reviewedBy: "", faq: [], relatedTool: "", relatedDestination: "", stage: "" });
      expect((await getStudioArticle(id))?.article.draft).toMatchObject({ authorId: "haider", faq: [], stage: "" });
    });

    it("A6: lists live guides tagged with a destination's countries, never drafts or insights", async () => {
      const gb = await create("uk-guide");
      await published(gb.id, await saved(gb.id, gb.revision, { slug: "uk-guide", countryTags: ["GB"] }));
      const ca = await create("canada-guide");
      await published(ca.id, await saved(ca.id, ca.revision, { slug: "canada-guide", countryTags: ["CA"] }));
      const insight = await create("uk-insight", "insight");
      await published(insight.id, await saved(insight.id, insight.revision, { slug: "uk-insight", countryTags: ["GB"] }));
      const draft = await create("uk-draft");
      await saved(draft.id, draft.revision, { slug: "uk-draft", countryTags: ["GB"] });
      expect((await findLiveGuidesForCountries(["GB"], 6)).map((guide) => guide.slug)).toEqual(["uk-guide"]);
      expect((await findLiveGuidesForCountries(["GB", "CA"], 6)).map((guide) => guide.slug).sort()).toEqual(["canada-guide", "uk-guide"]);
      expect(await findLiveGuidesForCountries([], 6)).toEqual([]);
    });

    it("never exposes a draft or an unpublished article", async () => {
      const { id, revision } = await create();
      await saved(id, revision, { body: "Secret draft" });
      expect(await findLiveArticle("guide", "fake-article")).toBeNull();
      expect(await findLiveArticles("guide")).toEqual([]);
      expect(await findSitemapArticles()).toEqual([]);
    });

    it("shows only the live copy while a newer draft exists", async () => {
      const { id, revision } = await create();
      const live = await published(id, await saved(id, revision, { body: "Live text" }));
      await saved(id, live, { title: "Draft title", body: "Draft text" });
      const article = await findLiveArticle("guide", "fake-article");
      expect(article).toMatchObject({ title: "Fake article", body: "Live text" });
      expect(JSON.stringify(await findLiveArticles("guide"))).not.toContain("Draft");
      expect(JSON.stringify(article)).not.toContain("Draft");
    });

    it("finds an article only under its own type", async () => {
      const { id, revision } = await create();
      await published(id, await saved(id, revision));
      expect(await findLiveArticle("insight", "fake-article")).toBeNull();
      expect(await findLiveArticles("insight")).toEqual([]);
      expect(await findSitemapArticles()).toMatchObject([{ path: "/guides/fake-article" }]);
    });

    it("removes an unpublished article from every public read", async () => {
      const { id, revision } = await create();
      const live = await published(id, await saved(id, revision));
      await call(unpublishArticleDefinition, { articleId: id, expectedRevision: live }, deps, editor);
      expect(await findLiveArticle("guide", "fake-article")).toBeNull();
      expect(await findLiveArticles("guide")).toEqual([]);
      expect(await findSitemapArticles()).toEqual([]);
    });
  });
});
