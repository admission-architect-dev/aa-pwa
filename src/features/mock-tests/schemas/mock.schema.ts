import { z } from "zod";

import { utmSchema } from "@/features/leads/schemas/lead.schema";

import { MAX_ANSWER_LENGTH, MOCK_ITEM_ORIGINS, MOCK_ITEM_TYPES, SAMPLE_FORM_KEY, SAMPLE_QUESTION_COUNT } from "../constants/mock.constants";
import { normaliseAnswer } from "../utils/score";

const text = (max: number) => z.string().trim().min(1).max(max);

const itemFileSchema = z
  .strictObject({
    itemKey: z.string().trim().regex(/^[a-z0-9-]{1,60}$/),
    type: z.enum(MOCK_ITEM_TYPES),
    stem: text(600),
    options: z.array(text(200)).max(6),
    accepted: z.array(text(MAX_ANSWER_LENGTH)).min(1).max(10),
    explanation: text(1000),
    origin: z.enum(MOCK_ITEM_ORIGINS),
  })
  .superRefine((item, ctx) => {
    if (item.type === "gap_fill") {
      if (item.options.length > 0) ctx.addIssue({ code: "custom", path: ["options"], message: "Gap-fill questions have no options" });
      return;
    }
    if (item.options.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "Add the answer options" });
    const options = new Set(item.options.map(normaliseAnswer));
    if (!item.accepted.every((answer) => options.has(normaliseAnswer(answer)))) {
      ctx.addIssue({ code: "custom", path: ["accepted"], message: "The answer must be one of the options" });
    }
  });

/** The content file the loader accepts (MOCK-01, MOCK-14). */
export const formFileSchema = z
  .strictObject({
    formKey: z.literal(SAMPLE_FORM_KEY),
    title: text(120),
    passage: z.strictObject({ title: text(160), paragraphs: z.array(text(3000)).min(1).max(12) }),
    items: z.array(itemFileSchema).length(SAMPLE_QUESTION_COUNT),
  })
  .superRefine((file, ctx) => {
    if (new Set(file.items.map((item) => item.itemKey)).size !== file.items.length) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "Question keys must be unique" });
    }
  });
export type FormFile = z.output<typeof formFileSchema>;

export const startSampleSchema = z.object({ turnstileToken: z.string().trim().min(1).max(2048), utm: utmSchema });

export const answerSchema = z.object({
  itemId: z.uuid(),
  value: z.string().trim().max(MAX_ANSWER_LENGTH),
  seq: z.number().int().min(1).max(1_000_000),
});
export const saveSampleAnswersSchema = z.object({ answers: z.array(answerSchema).min(1).max(SAMPLE_QUESTION_COUNT) });
export const emptySchema = z.object({});
