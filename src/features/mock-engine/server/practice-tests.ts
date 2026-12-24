import "server-only";

import { createHash } from "node:crypto";

import mongoose from "mongoose";
import { z } from "zod";

import { SpeakingAttemptModel, type SpeakingAttemptRecord } from "@/features/speaking-ai/server/speaking.model";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { newId } from "@/lib/db/base-schema";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";

import { type Numbered, numberQuestions, parsePracticeTest, type PracticeTestFile, studentTitle } from "../practice-test-file";
import { MAX_FILE_CHARS } from "../practice-test-limits";
import { ExamAttemptModel, type ExamAttemptRecord, type FormRecord, type FormSpeakingPart, QuestionModel, type QuestionRecord, StimulusModel, type StimulusRecord, TestFormModel } from "./engine.model";

/**
 * Beta practice tests: AI-written tests an Admin uploads as one file and
 * publishes before a teacher has checked them (owner's decision, 24 Dec 2026).
 * Everything belongs to the one test (`ownerFormKey`), so its questions never
 * reach practice sets, other tests or the authors' lists.
 */

// ─── Upload (Admin) ────────────────────────────────────────────────────────

const uploadSchema = z.object({ json: z.string().min(2).max(MAX_FILE_CHARS) });

export type UploadOutcome = { formId: string; outcome: "created" | "replaced" | "unchanged" };

function buildRecords(test: PracticeTestFile, userId: string, now: Date) {
  const owned = { exam: "IELTS" as const, origin: "ai_unreviewed" as const, ownerFormKey: test.formKey, createdBy: userId, createdAt: now, updatedAt: now };
  const stimulus = (fields: Pick<StimulusRecord, "title" | "kind"> & Partial<StimulusRecord>) => ({ _id: newId(), text: "", audioFileId: null, table: null, ...owned, ...fields });
  const passages = test.reading.passages.map((passage) => stimulus({ title: passage.title, kind: "passage", text: passage.paragraphs.join("\n\n") }));
  const base = { version: 1, status: "draft" as const, options: [], prompts: [], answer: [], tolerance: 0, partialCredit: false, explanation: "", skillTags: [], difficulty: 3, stimulusId: null, minWords: null, rubric: null, originNote: "", reviewedBy: null, ...owned };
  const reading = test.reading.questions.map((item, index) => ({
    ...base,
    _id: newId(),
    questionKey: `${test.formKey}-r${index + 1}`,
    section: "reading",
    type: item.type,
    stem: item.stem,
    options: item.options,
    prompts: item.prompts,
    answer: item.answer,
    marks: item.marks,
    explanation: item.explanation,
    stimulusId: passages[item.passage - 1]?._id ?? null,
  }));
  const data = test.writing.tasks.map((task) => (task.data ? stimulus({ title: task.data.title, kind: "data", table: { note: task.data.note, columns: task.data.columns, rows: task.data.rows } }) : null));
  const writing = test.writing.tasks.map((task, index) => ({
    ...base,
    _id: newId(),
    questionKey: `${test.formKey}-w${index + 1}`,
    section: "writing",
    type: "essay" as const,
    stem: task.stem,
    marks: 1,
    minWords: task.minWords,
    rubric: task.rubric,
    stimulusId: data[index]?._id ?? null,
  }));
  const section = (key: string, title: string, minutes: number, questions: { _id: string }[]) => ({ key, title, minutes, questionIds: questions.map((question) => question._id), hardQuestionIds: [], routeFrom: null, thresholdPercent: 60, poolCount: 0 });
  return {
    stimuli: [...passages, ...data.filter((item) => item !== null)],
    questions: [...reading, ...writing],
    form: {
      formKey: test.formKey,
      exam: "IELTS" as const,
      title: studentTitle(test.title),
      description: "",
      mode: "full" as const,
      sections: [section("reading", "Reading", test.reading.minutes, reading), section("writing", "Writing", test.writing.minutes, writing)],
      free: true,
      beta: true,
      speaking: test.speaking,
      status: "draft" as const,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    },
  };
}

/**
 * Checks the whole file and saves it as a draft. The same file again changes
 * nothing; a corrected file replaces a draft nobody could have taken; a test
 * that has ever been published can't be overwritten.
 */
export const uploadPracticeTestDefinition = {
  name: "mock.upload-practice-test",
  access: { kind: "permission", permission: "mock:publish" },
  input: uploadSchema,
  rateLimit: { limit: 60, windowMs: 60 * 60_000 },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const parsed = parsePracticeTest(input.json);
    if (!parsed.ok) throw new AppError("VALIDATION_FAILED", "Nothing was saved. Fix these in the file and upload it again.", parsed.problems.map((message) => ({ field: "file", code: "invalid", message })));
    const { test } = parsed;
    const contentHash = createHash("sha256").update(JSON.stringify(test)).digest("hex");
    const now = ctx.deps.clock.now();
    const records = buildRecords(test, user.id, now);
    const existing = () => TestFormModel.findOne({ formKey: test.formKey }).lean();

    const save = (): Promise<UploadOutcome> =>
      withTransaction(async (session) => {
        const current = await existing().session(session);
        if (current?.contentHash && current.contentHash === contentHash) return { formId: current._id, outcome: "unchanged" };
        if (current && (!current.beta || current.status !== "draft")) {
          throw new AppError("INVALID_STATE", "A test with this form key has already been published, so it can't be changed. Give the new version its own form key.");
        }
        if (current) {
          // Claimed in this transaction, so it can't be published halfway through.
          await QuestionModel.deleteMany({ ownerFormKey: test.formKey }, { session });
          await StimulusModel.deleteMany({ ownerFormKey: test.formKey }, { session });
        }
        await StimulusModel.insertMany(records.stimuli, { session });
        await QuestionModel.insertMany(records.questions, { session });
        if (current) {
          await TestFormModel.updateOne({ _id: current._id, status: "draft" }, { $set: { ...records.form, createdAt: current.createdAt, createdBy: current.createdBy, contentHash } }, { session });
          return { formId: current._id, outcome: "replaced" };
        }
        const [created] = await TestFormModel.create([{ ...records.form, contentHash }], { session });
        return { formId: created?._id ?? "", outcome: "created" };
      });

    let result: UploadOutcome;
    try {
      result = await save();
    } catch (error) {
      // Two uploads of the same new test at once: the other one won, so this one compares with it.
      if (!(error instanceof mongoose.mongo.MongoServerError && error.code === 11000)) throw error;
      result = await save();
    }
    if (result.outcome !== "unchanged") {
      await recordAudit({ actor: actorOf(user), action: "mock.practice_test_uploaded", targetType: "testForm", targetId: result.formId, meta: ctx.meta, after: { formKey: test.formKey, outcome: result.outcome } });
    }
    return result;
  },
} satisfies GuardDefinition<typeof uploadSchema, UploadOutcome>;

export type PracticeTestPreview = {
  id: string;
  formKey: string;
  title: string;
  status: FormRecord["status"];
  sections: { key: string; title: string; minutes: number; questions: Numbered<QuestionRecord>[] }[];
  stimuli: StimulusRecord[];
  speaking: FormSpeakingPart[];
};

/** Everything in the test, answers included. Call only after checking mock:publish. */
export async function getPracticeTestPreview(formId: string): Promise<PracticeTestPreview | null> {
  const form = await TestFormModel.findOne({ _id: formId, beta: true }).lean();
  if (!form) return null;
  const [questions, stimuli] = await Promise.all([QuestionModel.find({ ownerFormKey: form.formKey }).lean<QuestionRecord[]>(), StimulusModel.find({ ownerFormKey: form.formKey }).lean<StimulusRecord[]>()]);
  const byId = new Map(questions.map((question) => [question._id, question]));
  return {
    id: form._id,
    formKey: form.formKey,
    title: form.title,
    status: form.status,
    sections: form.sections.map((section) => ({ key: section.key, title: section.title, minutes: section.minutes, questions: numberQuestions(section.questionIds.map((id) => byId.get(id)).filter((question) => question !== undefined)) })),
    stimuli,
    speaking: form.speaking,
  };
}

// ─── Students ──────────────────────────────────────────────────────────────

/** The forms this student has started, in either half (Reading and Writing, or Speaking). */
export async function startedBetaForms(userId: string): Promise<Set<string>> {
  const [exams, speaking] = await Promise.all([
    ExamAttemptModel.find({ userId, beta: true }, { formId: 1 }).lean(),
    SpeakingAttemptModel.find({ userId, formId: op({ $ne: null }) }, { formId: 1 }).lean(),
  ]);
  return new Set([...exams.map((attempt) => attempt.formId), ...speaking.map((attempt) => attempt.formId ?? "")]);
}

/** A live form, or an unpublished beta test this student had already started: they may still finish it. */
export async function findStartableForm(userId: string, formId: string): Promise<FormRecord | null> {
  const form = await TestFormModel.findById(formId).lean<FormRecord>();
  if (!form) return null;
  if (form.status === "live") return form;
  return form.beta && form.status === "retired" && (await startedBetaForms(userId)).has(form._id) ? form : null;
}

export type PracticeTestPage = {
  id: string;
  title: string;
  minutes: { reading: number; writing: number };
  exam: { attemptId: string; status: ExamAttemptRecord["status"] } | null;
  speaking: { attemptId: string; status: SpeakingAttemptRecord["status"] } | null;
};

/** The student's page for one beta test: where they are in it, and nothing from inside it. */
export async function getPracticeTestPage(user: SessionUser, formId: string): Promise<PracticeTestPage | null> {
  const form = await findStartableForm(user.id, formId);
  if (!form?.beta) return null;
  const [exam, speaking] = await Promise.all([
    ExamAttemptModel.findOne({ userId: user.id, formId: form._id }, { status: 1 }).sort({ _id: -1 }).lean(),
    SpeakingAttemptModel.findOne({ userId: user.id, formId: form._id }, { status: 1 }).sort({ createdAt: -1 }).lean(),
  ]);
  const minutes = (key: string) => form.sections.find((section) => section.key === key)?.minutes ?? 0;
  return {
    id: form._id,
    title: form.title,
    minutes: { reading: minutes("reading"), writing: minutes("writing") },
    exam: exam ? { attemptId: exam._id, status: exam.status } : null,
    speaking: speaking ? { attemptId: speaking._id, status: speaking.status } : null,
  };
}
