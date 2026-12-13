import "server-only";

import { updateTag } from "next/cache";
import type { ClientSession, HydratedDocument } from "mongoose";

import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError, type ErrorDetail } from "@/lib/errors/app-error";

import { authorFor, DEFAULT_AUTHOR_ID } from "../constants/article-links";
import { ARTICLES_CACHE_TAG, type ArticleType, type RevisionKind } from "../constants/article.constants";
import { articleActionSchema, createArticleSchema, listRevisionsSchema, rollbackArticleSchema, saveArticleSchema, type SaveArticleInput } from "../schemas/article.schema";
import { type AssistantStatus, assistantStatus } from "@/features/knowledge-base/assistant-status";
import { syncArticleChunks } from "@/features/knowledge-base/server/kb-index";

import { type Article, type ArticleContent, ArticleModel, ArticleRevisionModel } from "./article.model";

const CONFLICT = "Someone else changed this article. Reload it and check their changes.";
const SLUG_TAKEN = "That web address is already used by another article";
const SLUG_LOCKED = "This web address can't change once an article has been published";
const REVISIONS_SHOWN = 50;
const ARTICLES_SHOWN = 200;

function requireUser(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

function slugError(message: string, code: string): AppError {
  return new AppError("VALIDATION_FAILED", message, [{ field: "slug", code, message }]);
}

function plainContent(content: ArticleContent): ArticleContent {
  return {
    title: content.title,
    summary: content.summary,
    body: content.body,
    countryTags: [...content.countryTags],
    seoTitle: content.seoTitle,
    seoDescription: content.seoDescription,
    reviewDate: content.reviewDate ?? null,
    // Articles saved before these fields existed don't have them.
    authorId: authorFor(content.authorId).id,
    reviewedBy: content.reviewedBy ?? "",
    faq: (content.faq ?? []).map((item) => ({ question: item.question, answer: item.answer })),
    relatedTool: content.relatedTool ?? "",
    relatedDestination: content.relatedDestination ?? "",
    stage: content.stage ?? "",
    useInAssistant: content.useInAssistant === true,
  };
}

async function addRevision(article: Pick<Article, "_id" | "slug" | "revision">, content: ArticleContent, kind: RevisionKind, actorId: string, now: Date, session: ClientSession) {
  await ArticleRevisionModel.create(
    [{ articleId: article._id, number: article.revision, kind, slug: article.slug, content: plainContent(content), actorId, createdAt: now }],
    { session },
  );
}

type Change = {
  articleId: string;
  expectedRevision: number;
  kind: RevisionKind;
  action: string;
  ctx: GuardContext;
  apply: (article: HydratedDocument<Article>, now: Date, session: ClientSession) => Promise<void> | void;
};

/** One audited change: conflict check, the edit, a new permanent revision. */
async function changeArticle({ articleId, expectedRevision, kind, action, ctx, apply }: Change): Promise<{ revision: number }> {
  const user = requireUser(ctx.user);
  const now = ctx.deps.clock.now();
  const revision = await withTransaction(async (session) => {
    const article = await ArticleModel.findById(articleId).session(session);
    if (!article) throw new AppError("NOT_FOUND", "Article not found.");
    if (article.revision !== expectedRevision) throw new AppError("INVALID_STATE", CONFLICT);
    await apply(article, now, session);
    article.revision += 1;
    article.updatedBy = user.id;
    await article.save({ session });
    await addRevision(article, article.draft, kind, user.id, now, session);
    await recordAudit(
      { actor: actorOf(user), action, targetType: "article", targetId: article._id, meta: ctx.meta, after: { revision: article.revision, slug: article.slug, isLive: article.live !== null } },
      session,
    );
    return article.revision;
  });
  return { revision };
}

export const createArticleDefinition = {
  name: "content.create",
  access: { kind: "permission", permission: "content:manage" },
  input: createArticleSchema,
  handler: async (input, ctx) => {
    const user = requireUser(ctx.user);
    const now = ctx.deps.clock.now();
    const draft: ArticleContent = { title: input.title, summary: "", body: "", countryTags: [], seoTitle: "", seoDescription: "", reviewDate: null, authorId: DEFAULT_AUTHOR_ID, reviewedBy: "", faq: [], relatedTool: "", relatedDestination: "", stage: "", useInAssistant: false };
    try {
      const id = await withTransaction(async (session) => {
        const [article] = await ArticleModel.create([{ type: input.type, slug: input.slug, draft, revision: 1, createdBy: user.id, updatedBy: user.id }], { session });
        if (!article) throw new Error("Article insert returned nothing");
        await addRevision(article, draft, "created", user.id, now, session);
        await recordAudit({ actor: actorOf(user), action: "article.created", targetType: "article", targetId: article._id, meta: ctx.meta, after: { type: input.type, slug: input.slug } }, session);
        return article._id;
      });
      return { id, revision: 1 };
    } catch (error) {
      if (isDuplicateKey(error)) throw slugError(SLUG_TAKEN, "slug_taken");
      throw error;
    }
  },
} satisfies GuardDefinition<typeof createArticleSchema, { id: string; revision: number }>;

function contentFrom(input: SaveArticleInput): ArticleContent {
  return {
    title: input.title,
    summary: input.summary,
    body: input.body,
    countryTags: input.countryTags,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
    reviewDate: input.reviewDate || null,
    authorId: input.authorId,
    reviewedBy: input.reviewedBy,
    faq: input.faq,
    relatedTool: input.relatedTool,
    relatedDestination: input.relatedDestination,
    stage: input.stage,
    useInAssistant: input.useInAssistant,
  };
}

export const saveArticleDefinition = {
  name: "content.save",
  access: { kind: "permission", permission: "content:manage" },
  input: saveArticleSchema,
  handler: async (input, ctx) => {
    try {
      const content = contentFrom(input);
      const { revision } = await changeArticle({
        articleId: input.articleId,
        expectedRevision: input.expectedRevision,
        kind: "saved",
        action: "article.saved",
        ctx,
        apply: (article) => {
          if (article.firstPublishedAt && article.slug !== input.slug) throw slugError(SLUG_LOCKED, "slug_locked");
          article.slug = input.slug;
          article.draft = content;
        },
      });
      // The stored, cleaned text, so the editor never shows something other than what was saved.
      return { revision, fields: { slug: input.slug, ...content } };
    } catch (error) {
      if (isDuplicateKey(error)) throw slugError(SLUG_TAKEN, "slug_taken");
      throw error;
    }
  },
} satisfies GuardDefinition<typeof saveArticleSchema, { revision: number; fields: ArticleContent & { slug: string } }>;

function publishProblems(draft: ArticleContent): ErrorDetail[] {
  const problems: ErrorDetail[] = [];
  if (!draft.summary) problems.push({ field: "summary", code: "required", message: "Add a summary" });
  if (!draft.body) problems.push({ field: "body", code: "required", message: "Write the article" });
  if (!draft.reviewDate) problems.push({ field: "reviewDate", code: "required", message: "Choose a review date" });
  return problems;
}

export const publishArticleDefinition = {
  name: "content.publish",
  access: { kind: "permission", permission: "content:manage" },
  input: articleActionSchema,
  handler: async (input, ctx) => {
    const result = await changeArticle({
      ...input,
      kind: "published",
      action: "article.published",
      ctx,
      apply: async (article, now, session) => {
        const draft = plainContent(article.draft);
        const problems = publishProblems(draft);
        if (problems.length > 0) throw new AppError("VALIDATION_FAILED", "This article isn't ready to publish.", problems);
        article.live = draft;
        article.firstPublishedAt ??= now;
        article.publishedAt = now;
        await syncArticleChunks({ _id: article._id, type: article.type, slug: article.slug, live: draft }, session);
      },
    });
    updateTag(ARTICLES_CACHE_TAG);
    return result;
  },
} satisfies GuardDefinition<typeof articleActionSchema, { revision: number }>;

export const unpublishArticleDefinition = {
  name: "content.unpublish",
  access: { kind: "permission", permission: "content:manage" },
  input: articleActionSchema,
  handler: async (input, ctx) => {
    const result = await changeArticle({
      ...input,
      kind: "unpublished",
      action: "article.unpublished",
      ctx,
      apply: async (article, _now, session) => {
        if (!article.live) throw new AppError("INVALID_STATE", "This article isn't published.");
        article.live = null;
        article.publishedAt = null;
        await syncArticleChunks({ _id: article._id, type: article.type, slug: article.slug, live: null }, session);
      },
    });
    updateTag(ARTICLES_CACHE_TAG);
    return result;
  },
} satisfies GuardDefinition<typeof articleActionSchema, { revision: number }>;

/** Puts an earlier revision back in the draft. The live page changes only on the next publish. */
export const rollbackArticleDefinition = {
  name: "content.rollback",
  access: { kind: "permission", permission: "content:manage" },
  input: rollbackArticleSchema,
  handler: (input, ctx) =>
    changeArticle({
      articleId: input.articleId,
      expectedRevision: input.expectedRevision,
      kind: "rolled_back",
      action: "article.rolled_back",
      ctx,
      apply: async (article, _now, session) => {
        const revision = await ArticleRevisionModel.findOne({ _id: input.revisionId, articleId: article._id }).session(session).lean();
        if (!revision) throw new AppError("NOT_FOUND", "Revision not found.");
        article.draft = plainContent(revision.content);
      },
    }),
} satisfies GuardDefinition<typeof rollbackArticleSchema, { revision: number }>;

export type StudioArticleRow = {
  id: string;
  type: ArticleType;
  slug: string;
  title: string;
  isLive: boolean;
  hasUnpublishedChanges: boolean;
  /** QA #33: null for drafts; otherwise whether the AI assistant uses the live copy, and why not. */
  assistant: AssistantStatus | null;
  updatedAt: string;
};

export type StudioRevision = { id: string; number: number; kind: RevisionKind; title: string; createdAt: string };

export type StudioArticle = {
  article: Omit<StudioArticleRow, "title" | "updatedAt" | "assistant"> & { slugLocked: boolean; revision: number; draft: ArticleContent };
  revisions: StudioRevision[];
  hasMoreRevisions: boolean;
};

function hasChanges(article: Pick<Article, "draft" | "live">): boolean {
  return article.live !== null && JSON.stringify(plainContent(article.draft)) !== JSON.stringify(plainContent(article.live));
}

/** For Studio pages, which check `content:manage` themselves. */
export async function listStudioArticles(now: Date): Promise<StudioArticleRow[]> {
  const rows = await ArticleModel.find().sort({ updatedAt: -1 }).limit(ARTICLES_SHOWN).lean();
  return rows.map((article) => ({
    id: article._id,
    type: article.type,
    slug: article.slug,
    title: article.draft.title,
    isLive: article.live !== null,
    hasUnpublishedChanges: hasChanges(article),
    assistant: assistantStatus(article.live, now),
    updatedAt: article.updatedAt.toISOString(),
  }));
}

export async function getStudioArticle(id: string): Promise<StudioArticle | null> {
  const article = await ArticleModel.findById(id).lean();
  if (!article) return null;
  const { revisions, hasMore } = await revisionPage(id);
  return {
    article: {
      id: article._id,
      type: article.type,
      slug: article.slug,
      slugLocked: article.firstPublishedAt !== null,
      isLive: article.live !== null,
      hasUnpublishedChanges: hasChanges(article),
      revision: article.revision,
      draft: plainContent(article.draft),
    },
    revisions,
    hasMoreRevisions: hasMore,
  };
}

/** Newest first, a page at a time, so every revision stays reachable (CMS-03). */
async function revisionPage(articleId: string, before?: number): Promise<{ revisions: StudioRevision[]; hasMore: boolean }> {
  const filter = before === undefined ? { articleId } : { articleId, number: op({ $lt: before }) };
  const rows = await ArticleRevisionModel.find(filter).sort({ number: -1 }).limit(REVISIONS_SHOWN + 1).lean();
  return {
    hasMore: rows.length > REVISIONS_SHOWN,
    revisions: rows.slice(0, REVISIONS_SHOWN).map((revision) => ({
      id: revision._id,
      number: revision.number,
      kind: revision.kind,
      title: revision.content.title,
      createdAt: revision.createdAt.toISOString(),
    })),
  };
}

export const listArticleRevisionsDefinition = {
  name: "content.list-revisions",
  access: { kind: "permission", permission: "content:manage" },
  input: listRevisionsSchema,
  handler: (input) => revisionPage(input.articleId, input.before),
} satisfies GuardDefinition<typeof listRevisionsSchema, { revisions: StudioRevision[]; hasMore: boolean }>;
