import { Schema } from "mongoose";

import { BASE_SCHEMA_OPTIONS, ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import { type AuthorId, DEFAULT_AUTHOR_ID, type GuideStage, type RelatedTool } from "../constants/article-links";
import { ARTICLE_TYPES, type ArticleType, REVISION_KINDS, type RevisionKind } from "../constants/article.constants";

export type ArticleFaqItem = { question: string; answer: string };

export type ArticleContent = {
  title: string;
  summary: string;
  /** Markdown. HTML is removed on save and ignored when rendered. */
  body: string;
  /** ISO country codes. */
  countryTags: string[];
  seoTitle: string;
  seoDescription: string;
  /** YYYY-MM-DD: when this content should next be checked for accuracy. */
  reviewDate: string | null;
  /** An id from AUTHORS; articles saved before authors existed have none and read as the default author. */
  authorId: AuthorId;
  /** Optional name of the person who checked the article. */
  reviewedBy: string;
  /** Shown on the page and as FAQPage JSON-LD, from the same items. */
  faq: ArticleFaqItem[];
  /** "" or one free tool shown as the call-to-action. */
  relatedTool: RelatedTool | "";
  /** "" or a destination slug, linked when that destination is published. */
  relatedDestination: string;
  /** "" or the student stage /guides groups the article under. */
  stage: GuideStage | "";
  /** CMS-02: the editor confirmed the AI assistant may use the published version. */
  useInAssistant: boolean;
};

/**
 * CMS-01. `draft` is what editors work on; `live` is the only copy the public
 * site reads, and changes only on publish or unpublish.
 */
export type Article = {
  _id: string;
  type: ArticleType;
  slug: string;
  draft: ArticleContent;
  live: ArticleContent | null;
  /** Goes up on every change, and is the conflict check between editors. */
  revision: number;
  /** Set once; a published slug never changes, so shared links keep working. */
  firstPublishedAt: Date | null;
  publishedAt: Date | null;
  createdBy: string;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
};

const contentSchema = new Schema<ArticleContent>(
  {
    title: { type: String, required: true },
    summary: { type: String, default: "" },
    body: { type: String, default: "" },
    countryTags: { type: [String], default: [] },
    seoTitle: { type: String, default: "" },
    seoDescription: { type: String, default: "" },
    reviewDate: { type: String, default: null },
    authorId: { type: String, default: DEFAULT_AUTHOR_ID },
    reviewedBy: { type: String, default: "" },
    faq: { type: [new Schema<ArticleFaqItem>({ question: { type: String, required: true }, answer: { type: String, required: true } }, { _id: false })], default: [] },
    relatedTool: { type: String, default: "" },
    relatedDestination: { type: String, default: "" },
    stage: { type: String, default: "" },
    useInAssistant: { type: Boolean, default: false },
  },
  { _id: false },
);

const articleSchema = new Schema<Article>(
  {
    _id: ID_FIELD,
    type: { type: String, required: true, enum: ARTICLE_TYPES },
    slug: { type: String, required: true },
    draft: { type: contentSchema, required: true },
    live: { type: contentSchema, default: null },
    revision: { type: Number, required: true, default: 1 },
    firstPublishedAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
  },
  { ...BASE_SCHEMA_OPTIONS, collection: "articles" },
);
articleSchema.index({ slug: 1 }, { unique: true });
articleSchema.index({ type: 1, publishedAt: -1 });
articleSchema.index({ updatedAt: -1 });

export const ArticleModel = defineModel<Article>("Article", articleSchema);

export type ArticleRevision = {
  _id: string;
  articleId: string;
  number: number;
  kind: RevisionKind;
  slug: string;
  content: ArticleContent;
  actorId: string;
  createdAt: Date;
};

const revisionSchema = new Schema<ArticleRevision>(
  {
    _id: ID_FIELD,
    articleId: { type: String, required: true },
    number: { type: Number, required: true },
    kind: { type: String, required: true, enum: REVISION_KINDS },
    slug: { type: String, required: true },
    content: { type: contentSchema, required: true },
    actorId: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { collection: "articleRevisions", versionKey: false, strict: true },
);
revisionSchema.index({ articleId: 1, number: -1 }, { unique: true });

const PERMANENT = "Article revisions are permanent";
for (const operation of ["updateOne", "updateMany", "findOneAndUpdate", "findOneAndReplace", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"] as const) {
  revisionSchema.pre(operation, function blockChange() {
    throw new Error(PERMANENT);
  });
}
for (const operation of ["updateOne", "deleteOne"] as const) {
  revisionSchema.pre(operation, { document: true, query: false }, function blockDocumentChange() {
    throw new Error(PERMANENT);
  });
}
revisionSchema.pre("bulkWrite", function blockBulkWrite() {
  throw new Error(PERMANENT);
});
revisionSchema.pre("save", function blockResave() {
  if (!this.isNew) throw new Error(PERMANENT);
});

export const ArticleRevisionModel = defineModel<ArticleRevision>("ArticleRevision", revisionSchema);
