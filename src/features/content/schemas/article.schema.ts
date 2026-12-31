import { z } from "zod";

import { toPlainText } from "@/lib/text/plain-text";
import { countryCodeSchema } from "@/lib/validation/common";

import { DESTINATIONS } from "@/features/destinations/data/destinations";

import { AUTHOR_IDS, GUIDE_STAGE_IDS, MAX_ARTICLE_FAQ, RELATED_TOOL_IDS } from "../constants/article-links";
import { ARTICLE_TYPES, MAX_SLUG_LENGTH, SLUG_PATTERN } from "../constants/article.constants";

const DANGEROUS_BLOCK = /<(script|style|iframe|object|embed|noscript|svg|math|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const UNCLOSED_COMMENT = /<!--/g;
// A real tag name followed by a space, slash or `>`. Markdown autolinks like <https://x> don't match.
const HTML_TAG = /<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi;

/**
 * CMS-01: removes HTML from a Markdown body on save, repeating until stable so
 * nested tricks can't survive. An unclosed tag loses only the tag, never the
 * writing after it. The renderer also ignores HTML, as a second layer.
 */
export function stripHtmlFromMarkdown(value: string): string {
  let current = value;
  for (let pass = 0; pass < 5; pass += 1) {
    const next = current.replace(DANGEROUS_BLOCK, "").replace(HTML_COMMENT, "").replace(UNCLOSED_COMMENT, "").replace(HTML_TAG, "");
    if (next === current) break;
    current = next;
  }
  return current;
}

const plainText = (max: number, tooLong: string) =>
  z
    .string()
    .trim()
    .max(max, tooLong)
    .transform((value) => toPlainText(value));

export const slugSchema = z
  .string()
  .trim()
  .min(1, "Enter a web address")
  .max(MAX_SLUG_LENGTH, `Use ${MAX_SLUG_LENGTH} characters or fewer`)
  .regex(SLUG_PATTERN, "Use lower-case letters, numbers and single hyphens");

const titleSchema = plainText(120, "Use 120 characters or fewer").pipe(z.string().min(1, "Enter a title"));

export const createArticleSchema = z.object({
  type: z.enum(ARTICLE_TYPES, { error: "Choose a guide or an insight" }),
  slug: slugSchema,
  title: titleSchema,
});

/** "" means none chosen. */
const optionalChoice = <T extends string>(values: readonly [T, ...T[]], message: string) => z.union([z.literal(""), z.enum(values, { error: message })]);

const DESTINATION_SLUGS = DESTINATIONS.map((destination) => destination.slug) as [string, ...string[]];

/** One visible question and answer; the FAQPage JSON-LD is built from the same item. */
export const faqItemSchema = z.object({
  question: plainText(200, "Use 200 characters or fewer").pipe(z.string().min(1, "Enter a question")),
  answer: plainText(1000, "Use 1,000 characters or fewer").pipe(z.string().min(1, "Enter an answer")),
});

/** A draft may be incomplete; publishing checks the required fields. */
export const saveArticleSchema = z.object({
  articleId: z.uuid(),
  expectedRevision: z.number().int().min(1),
  slug: slugSchema,
  title: titleSchema,
  summary: plainText(300, "Use 300 characters or fewer"),
  body: z
    .string()
    .trim()
    .max(100_000, "Use 100,000 characters or fewer")
    .transform((value) => stripHtmlFromMarkdown(value).trim()),
  countryTags: z
    .array(countryCodeSchema)
    .max(10, "Use 10 countries or fewer")
    .transform((tags) => [...new Set(tags)]),
  seoTitle: plainText(70, "Use 70 characters or fewer"),
  seoDescription: plainText(160, "Use 160 characters or fewer"),
  reviewDate: z.union([z.literal(""), z.iso.date("Enter a valid date")]),
  authorId: z.enum(AUTHOR_IDS, { error: "Choose an author" }),
  reviewedBy: plainText(100, "Use 100 characters or fewer"),
  faq: z.array(faqItemSchema).max(MAX_ARTICLE_FAQ, `Use ${MAX_ARTICLE_FAQ} questions or fewer`),
  relatedTool: optionalChoice(RELATED_TOOL_IDS, "Choose a tool from the list"),
  relatedDestination: optionalChoice(DESTINATION_SLUGS, "Choose a destination from the list"),
  stage: optionalChoice(GUIDE_STAGE_IDS, "Choose a stage from the list"),
  useInAssistant: z.boolean().default(false),
});
export type SaveArticleInput = z.output<typeof saveArticleSchema>;

export const articleActionSchema = z.object({ articleId: z.uuid(), expectedRevision: z.number().int().min(1) });
export const rollbackArticleSchema = articleActionSchema.extend({ revisionId: z.uuid() });
export const listRevisionsSchema = z.object({ articleId: z.uuid(), before: z.number().int().min(1) });
