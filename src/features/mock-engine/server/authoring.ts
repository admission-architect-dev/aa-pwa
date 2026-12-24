import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { detectAudioType } from "@/lib/files/audio";
import { putFile } from "@/lib/storage/file-store";

import { AUTHOR_ORIGIN_LIST, EXAM_LIST, EXAMS, type ExamKey, QUESTION_TYPE_LIST, type QuestionStatus } from "../constants/engine.constants";
import { RUBRICS } from "../rubrics";
import { type FormSection, QuestionModel, type QuestionRecord, ScaleModel, StimulusModel, TestFormModel } from "./engine.model";

const sectionOf = (exam: ExamKey) => Object.keys(EXAMS[exam].sections);

export const questionSchema = z
  .object({
    /** Editing an existing question: its key. New questions get a key from the server. */
    questionKey: z.string().trim().regex(/^[a-z0-9-]{3,60}$/).optional(),
    exam: z.enum(EXAM_LIST),
    section: z.string().trim().min(1).max(40),
    type: z.enum(QUESTION_TYPE_LIST),
    stem: z.string().trim().min(3).max(5000),
    options: z.array(z.string().trim().min(1).max(500)).max(12),
    prompts: z.array(z.string().trim().min(1).max(500)).max(12),
    answer: z.array(z.string().trim().min(1).max(500)).max(12),
    tolerance: z.coerce.number().min(0).max(1_000_000),
    marks: z.coerce.number().min(0.5).max(20),
    partialCredit: z.boolean(),
    explanation: z.string().trim().max(5000),
    skillTags: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/)).max(8),
    difficulty: z.coerce.number().int().min(1).max(5),
    stimulusId: z.uuid().nullable(),
    minWords: z.coerce.number().int().min(0).max(2000).nullable(),
    rubric: z.string().trim().max(40).nullable(),
    origin: z.enum(AUTHOR_ORIGIN_LIST),
    originNote: z.string().trim().max(500),
  })
  .superRefine((value, ctx) => {
    if (!sectionOf(value.exam).includes(value.section)) ctx.addIssue({ code: "custom", path: ["section"], message: `${EXAMS[value.exam].label} has no such section` });
    const needsOptions = ["single_choice", "multiple_choice"].includes(value.type);
    if (needsOptions && value.options.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "Add at least two options" });
    if (needsOptions && value.answer.some((answer) => !value.options.includes(answer))) ctx.addIssue({ code: "custom", path: ["answer"], message: "Answers must be among the options" });
    if (value.type === "true_false_not_given" && value.answer.some((answer) => !["TRUE", "FALSE", "NOT GIVEN", "YES", "NO"].includes(answer.toUpperCase()))) {
      ctx.addIssue({ code: "custom", path: ["answer"], message: "Use TRUE, FALSE, NOT GIVEN (or YES / NO)" });
    }
    if (value.type === "matching" && (value.prompts.length === 0 || value.answer.length !== value.prompts.length)) ctx.addIssue({ code: "custom", path: ["answer"], message: "Give one answer per prompt" });
    if (value.type === "numeric" && (value.answer.length !== 1 || !Number.isFinite(Number(value.answer[0])))) ctx.addIssue({ code: "custom", path: ["answer"], message: "Give one number" });
    if (value.type === "essay" && (!value.rubric || !Object.hasOwn(RUBRICS, value.rubric))) ctx.addIssue({ code: "custom", path: ["rubric"], message: "Choose a grading rubric" });
    if (value.type !== "essay" && value.answer.length === 0) ctx.addIssue({ code: "custom", path: ["answer"], message: "Give the correct answer" });
  });

/**
 * MOCK-01: authors write drafts. Saving an existing key edits its draft, or,
 * if the latest version is live or in review, creates the next version as a draft.
 */
export const saveQuestionDefinition = {
  name: "mock.save-question",
  access: { kind: "permission", permission: "mock:author" },
  input: questionSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    if (input.stimulusId && !(await StimulusModel.exists({ _id: input.stimulusId, exam: input.exam, ownerFormKey: null }))) throw new AppError("VALIDATION_FAILED", "That passage or audio isn't for this exam.");
    const { questionKey: givenKey, ...fields } = input;
    const latest = givenKey ? await QuestionModel.findOne({ questionKey: givenKey }).sort({ version: -1 }).lean() : null;
    if (givenKey && (!latest || latest.ownerFormKey)) throw new AppError("NOT_FOUND", "Question not found.");
    if (latest && latest.status === "draft") {
      await QuestionModel.updateOne({ _id: latest._id, status: "draft" }, { $set: { ...fields, updatedAt: now } });
      return { id: latest._id, questionKey: latest.questionKey, version: latest.version };
    }
    const questionKey = latest?.questionKey ?? `${input.exam.toLowerCase()}-${input.section.replace(/_/g, "-")}-${crypto.randomUUID().slice(0, 8)}`;
    const version = (latest?.version ?? 0) + 1;
    const [created] = await QuestionModel.create([{ ...fields, questionKey, version, status: "draft", createdBy: user.id, reviewedBy: null, createdAt: now, updatedAt: now }]);
    await recordAudit({ actor: actorOf(user), action: "mock.question_saved", targetType: "question", targetId: created?._id ?? null, meta: ctx.meta, after: { questionKey, version } });
    return { id: created?._id ?? "", questionKey, version };
  },
} satisfies GuardDefinition<typeof questionSchema, { id: string; questionKey: string; version: number }>;

const transitionSchema = z.object({ questionId: z.uuid(), to: z.enum(["in_review", "live", "retired", "draft"]) });

/**
 * MOCK-01 workflow: author sends for review (or back to draft); only an Admin
 * makes a question live (which retires the previous live version) or retires it.
 */
export const transitionQuestionDefinition = {
  name: "mock.transition-question",
  access: { kind: "permission", permission: "mock:author" },
  input: transitionSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const question = await QuestionModel.findById(input.questionId).lean();
    // An uploaded test is published and unpublished as a whole.
    if (!question || question.ownerFormKey) throw new AppError("NOT_FOUND", "Question not found.");
    const allowed: Record<string, string[]> = { draft: ["in_review"], in_review: ["draft", "live"], live: ["retired"], retired: [] };
    if (!allowed[question.status]?.includes(input.to)) throw new AppError("INVALID_STATE", `A ${question.status.replace("_", " ")} question can't move to ${input.to.replace("_", " ")}.`);
    if ((input.to === "live" || input.to === "retired") && !user.permissions.has("mock:publish")) throw new AppError("FORBIDDEN", "Only an Admin can publish or retire questions.");
    const now = ctx.deps.clock.now();
    if (input.to === "live") {
      await QuestionModel.updateMany({ questionKey: question.questionKey, status: "live" }, { $set: { status: "retired", updatedAt: now } });
    }
    await QuestionModel.updateOne({ _id: question._id }, { $set: { status: input.to, ...(input.to === "live" ? { reviewedBy: user.id } : {}), updatedAt: now } });
    await recordAudit({ actor: actorOf(user), action: "mock.question_status", targetType: "question", targetId: question._id, meta: ctx.meta, before: { status: question.status }, after: { status: input.to } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof transitionSchema, { ok: true }>;

const stimulusSchema = z.object({
  exam: z.enum(EXAM_LIST),
  title: z.string().trim().min(2).max(200),
  kind: z.enum(["passage", "data"]),
  text: z.string().trim().min(1).max(30_000),
  origin: z.enum(AUTHOR_ORIGIN_LIST),
});

/** A reading passage or data set. Audio is uploaded through its own route. */
export const createStimulusDefinition = {
  name: "mock.create-stimulus",
  access: { kind: "permission", permission: "mock:author" },
  input: stimulusSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const [created] = await StimulusModel.create([{ ...input, audioFileId: null, createdBy: user.id, createdAt: now, updatedAt: now }]);
    return { id: created?._id ?? "" };
  },
} satisfies GuardDefinition<typeof stimulusSchema, { id: string }>;

export const MAX_AUDIO_BYTES = 30 * 1024 * 1024;

const audioSchema = z.object({
  exam: z.enum(EXAM_LIST),
  title: z.string().trim().min(2).max(200),
  origin: z.enum(AUTHOR_ORIGIN_LIST),
  transcript: z.string().trim().max(30_000).optional(),
  body: z.instanceof(Uint8Array),
});

/** POST /api/v1/mock/audio?exam=…&title=…&origin=… with the audio file as the body (listening). */
export const uploadAudioStimulusDefinition = {
  name: "mock.upload-audio",
  access: { kind: "permission", permission: "mock:author" },
  input: audioSchema,
  rateLimit: { limit: 60, windowMs: 60 * 60_000 },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const type = detectAudioType(input.body);
    if (!type) throw new AppError("VALIDATION_FAILED", "Use an MP3, M4A, OGG or WAV file.");
    const fileId = await putFile(input.body, { ownerId: "mock-bank", kind: "mock-audio", contentType: type.mime }, `audio.${type.extension}`);
    const now = ctx.deps.clock.now();
    const [created] = await StimulusModel.create([
      { exam: input.exam, title: input.title, kind: "audio", text: input.transcript ?? "", audioFileId: fileId, origin: input.origin, createdBy: user.id, createdAt: now, updatedAt: now },
    ]);
    return { id: created?._id ?? "" };
  },
} satisfies GuardDefinition<typeof audioSchema, { id: string }>;

const formSectionInput = z.object({
  key: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(120),
  minutes: z.coerce.number().int().min(1).max(240),
  /** Question keys; the current live version of each is used. */
  questionKeys: z.array(z.string().trim().min(3).max(60)).max(120),
  hardQuestionKeys: z.array(z.string().trim().min(3).max(60)).max(120),
  routeFrom: z.string().trim().max(40).nullable(),
  thresholdPercent: z.coerce.number().int().min(1).max(100),
  poolCount: z.coerce.number().int().min(0).max(100),
});

const formSchema = z.object({
  formKey: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/),
  exam: z.enum(EXAM_LIST),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().max(1000),
  mode: z.enum(["full", "practice"]),
  free: z.boolean(),
  sections: z.array(formSectionInput).min(1).max(8),
});

/**
 * Creates a form (draft) from live questions. Full mocks pin exact versions,
 * so later edits never change a form people are taking (MOCK-01).
 */
export const createFormDefinition = {
  name: "mock.create-form",
  access: { kind: "permission", permission: "mock:publish" },
  input: formSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (await TestFormModel.exists({ formKey: input.formKey })) throw new AppError("VALIDATION_FAILED", "That form key is taken.", [{ field: "formKey", code: "duplicate", message: "That form key is taken." }]);
    const keys = new Set<string>();
    for (const section of input.sections) {
      if (!sectionOf(input.exam).includes(section.key)) throw new AppError("VALIDATION_FAILED", `${section.key} isn't a section of ${EXAMS[input.exam].label}.`);
      if (keys.has(section.key)) throw new AppError("VALIDATION_FAILED", "Each section only once.");
      if (section.routeFrom && !keys.has(section.routeFrom)) throw new AppError("VALIDATION_FAILED", "A section can only route from an earlier section.");
      keys.add(section.key);
      if (input.mode === "full" && section.questionKeys.length === 0) throw new AppError("VALIDATION_FAILED", `Add questions to ${section.title}.`);
      if (input.mode === "practice" && section.poolCount === 0) throw new AppError("VALIDATION_FAILED", "Practice sections need a number of questions to draw.");
    }
    const resolve = async (questionKeys: string[], section: string): Promise<string[]> => {
      if (questionKeys.length === 0) return [];
      const live = await QuestionModel.find({ questionKey: op({ $in: questionKeys }), status: "live", exam: input.exam, section, ownerFormKey: null }, { _id: 1, questionKey: 1 }).lean();
      const byKey = new Map(live.map((question) => [question.questionKey, question._id]));
      const missing = questionKeys.filter((key) => !byKey.has(key));
      if (missing.length > 0) throw new AppError("VALIDATION_FAILED", `These aren't live ${section} questions: ${missing.slice(0, 5).join(", ")}`);
      return questionKeys.map((key) => byKey.get(key) ?? "");
    };
    const sections: FormSection[] = [];
    for (const section of input.sections) {
      sections.push({
        key: section.key,
        title: section.title,
        minutes: section.minutes,
        questionIds: await resolve(section.questionKeys, section.key),
        hardQuestionIds: await resolve(section.hardQuestionKeys, section.key),
        routeFrom: section.routeFrom,
        thresholdPercent: section.thresholdPercent,
        poolCount: input.mode === "practice" ? section.poolCount : 0,
      });
    }
    const now = ctx.deps.clock.now();
    const [created] = await TestFormModel.create([{ formKey: input.formKey, exam: input.exam, title: input.title, description: input.description, mode: input.mode, free: input.free, sections, status: "draft", createdBy: user.id, createdAt: now, updatedAt: now }]);
    await recordAudit({ actor: actorOf(user), action: "mock.form_created", targetType: "testForm", targetId: created?._id ?? null, meta: ctx.meta, after: { formKey: input.formKey } });
    return { id: created?._id ?? "" };
  },
} satisfies GuardDefinition<typeof formSchema, { id: string }>;

const formStatusSchema = z.object({ formId: z.uuid(), status: z.enum(["live", "retired"]) });

export const setFormStatusDefinition = {
  name: "mock.set-form-status",
  access: { kind: "permission", permission: "mock:publish" },
  input: formStatusSchema,
  handler: async (input, ctx) => {
    const now = ctx.deps.clock.now();
    await withTransaction(async (session) => {
      const form = await TestFormModel.findOneAndUpdate({ _id: input.formId }, { $set: { status: input.status, updatedAt: now } }, { session, projection: { formKey: 1, beta: 1 } }).lean();
      if (!form) throw new AppError("NOT_FOUND", "Form not found.");
      if (form.beta && input.status === "live") {
        const missing = await StimulusModel.countDocuments({ ownerFormKey: form.formKey, audioName: op({ $ne: null }), audioFileId: null }).session(session);
        if (missing > 0) throw new AppError("INVALID_STATE", `Add the Listening recordings first: ${missing} still missing.`);
      }
      // Published by an Admin, but nobody has reviewed them: reviewedBy stays empty.
      if (form.beta) await QuestionModel.updateMany({ ownerFormKey: form.formKey }, { $set: { status: input.status, updatedAt: now } }, { session });
    });
    await recordAudit({ actor: actorOf(ctx.user), action: "mock.form_status", targetType: "testForm", targetId: input.formId, meta: ctx.meta, after: { status: input.status } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof formStatusSchema, { ok: true }>;

const scaleSchema = z.object({
  exam: z.enum(EXAM_LIST),
  section: z.string().trim().min(1).max(40),
  /** One row per line: "minimum raw, score", e.g. "30, 7". */
  rows: z
    .array(z.object({ minRaw: z.coerce.number().min(0).max(1000), score: z.coerce.number().min(0).max(10_000) }))
    .min(1)
    .max(200),
  sourceNote: z.string().trim().min(5, "Say where this table comes from").max(500),
});

/** MOCK-06: a new table version becomes active; results already scored keep their version. */
export const setScaleDefinition = {
  name: "mock.set-scale",
  access: { kind: "permission", permission: "mock:publish" },
  input: scaleSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    if (!sectionOf(input.exam).includes(input.section)) throw new AppError("VALIDATION_FAILED", "Unknown section for this exam.");
    const latest = await ScaleModel.findOne({ exam: input.exam, section: input.section }).sort({ version: -1 }).lean();
    const now = ctx.deps.clock.now();
    await ScaleModel.updateMany({ exam: input.exam, section: input.section, active: true }, { $set: { active: false } });
    const [created] = await ScaleModel.create([{ exam: input.exam, section: input.section, version: (latest?.version ?? 0) + 1, rows: input.rows, sourceNote: input.sourceNote, active: true, createdBy: user.id, createdAt: now }]);
    await recordAudit({ actor: actorOf(user), action: "mock.scale_set", targetType: "scoreScale", targetId: created?._id ?? null, meta: ctx.meta, after: { exam: input.exam, section: input.section, version: created?.version } });
    return { version: created?.version ?? 0 };
  },
} satisfies GuardDefinition<typeof scaleSchema, { version: number }>;

export type QuestionListItem = Pick<QuestionRecord, "_id" | "questionKey" | "version" | "status" | "exam" | "section" | "type" | "stem" | "origin">;

export async function listQuestionsForAuthors(filter: { exam?: ExamKey; status?: string }): Promise<QuestionListItem[]> {
  const query: Record<string, unknown> = { ownerFormKey: null };
  if (filter.exam) query.exam = filter.exam;
  if (filter.status) query.status = filter.status;
  return QuestionModel.find(query, { questionKey: 1, version: 1, status: 1, exam: 1, section: 1, type: 1, stem: 1, origin: 1 }).sort({ updatedAt: -1 }).limit(300).lean();
}

export async function getQuestionForAuthors(questionId: string): Promise<QuestionRecord | null> {
  return QuestionModel.findOne({ _id: questionId, ownerFormKey: null }).lean();
}

export async function listStimuli(exam?: ExamKey): Promise<{ id: string; title: string; kind: string; exam: ExamKey }[]> {
  const records = await StimulusModel.find({ ownerFormKey: null, ...(exam ? { exam } : {}) }, { title: 1, kind: 1, exam: 1 }).sort({ createdAt: -1 }).limit(200).lean();
  return records.map((record) => ({ id: record._id, title: record.title, kind: record.kind, exam: record.exam }));
}

export async function listFormsForAdmin(): Promise<{ id: string; formKey: string; title: string; exam: ExamKey; mode: string; status: string; free: boolean; beta: boolean; checked: boolean; sections: number }[]> {
  const forms = await TestFormModel.find({}).sort({ createdAt: -1 }).limit(200).lean();
  return forms.map((form) => ({ id: form._id, formKey: form.formKey, title: form.title, exam: form.exam, mode: form.mode, status: form.status, free: form.free, beta: Boolean(form.beta), checked: Boolean(form.check), sections: form.sections.length }));
}

export async function listScales(): Promise<{ exam: ExamKey; section: string; version: number; rows: number; sourceNote: string }[]> {
  const scales = await ScaleModel.find({ active: true }).sort({ exam: 1, section: 1 }).lean();
  return scales.map((scale) => ({ exam: scale.exam, section: scale.section, version: scale.version, rows: scale.rows.length, sourceNote: scale.sourceNote }));
}

const REPORTED: QuestionStatus[] = ["live", "in_review"];

/** MOCK-14 copyright report: counts by origin, and live items whose origin note is empty for licensed content. */
export async function copyrightReport(): Promise<{ byOrigin: Record<string, number>; licensedWithoutNote: string[] }> {
  const counts = await QuestionModel.aggregate<{ _id: string; count: number }>([{ $match: { status: op({ $in: REPORTED }) } }, { $group: { _id: "$origin", count: { $sum: 1 } } }]);
  const missing = await QuestionModel.find({ status: op({ $in: REPORTED }), origin: "licensed", originNote: "" }, { questionKey: 1 }).limit(200).lean();
  return { byOrigin: Object.fromEntries(counts.map((row) => [row._id, row.count])), licensedWithoutNote: missing.map((question) => question.questionKey) };
}
