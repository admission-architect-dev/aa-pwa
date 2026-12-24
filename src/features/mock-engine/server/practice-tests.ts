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
import { detectAudioType } from "@/lib/files/audio";
import { deleteFile, putFile, readFile } from "@/lib/storage/file-store";
import { DISPLAY_TIME_ZONE } from "@/lib/time/format-date";
import { toLocalParts } from "@/lib/time/zoned";

import { betaLabel, type ExamKey } from "../constants/engine.constants";
import { type BuiltTest, firstNumber, type Numbered, numberQuestions, parsePracticeTest } from "../practice-test-file";
import { MAX_FILE_CHARS, MAX_MP3_BYTES } from "../practice-test-limits";
import { attemptKey, canTakeTest } from "./practice-access";
import { ExamAttemptModel, type ExamAttemptRecord, type FormRecord, type FormSection, type FormSpeakingPart, QuestionModel, type QuestionRecord, StimulusModel, type StimulusRecord, type TeacherCheck, TestFormModel } from "./engine.model";

/**
 * Practice tests: AI-written tests an Admin uploads as one file and may publish
 * before a teacher has checked them (owner's decision, 24 Dec 2026).
 * Everything belongs to the one test (`ownerFormKey`), so its questions never
 * reach practice sets, other tests or the authors' lists.
 */

// ─── Upload (Admin) ────────────────────────────────────────────────────────

const uploadSchema = z.object({ json: z.string().min(2).max(MAX_FILE_CHARS) });

/** `missingAudio`: Listening recordings that still have to be added, by file name. */
export type UploadOutcome = { formId: string; outcome: "created" | "replaced" | "unchanged"; missingAudio: string[] };

const missingAudioOf = async (formKey: string): Promise<string[]> => (await StimulusModel.find({ ownerFormKey: formKey, audioName: op({ $ne: null }), audioFileId: null }, { audioName: 1 }).sort({ title: 1 }).lean()).map((stimulus) => stimulus.audioName ?? "");

function buildRecords(test: BuiltTest, userId: string, now: Date) {
  const owned = { exam: test.exam, origin: "ai_unreviewed" as const, ownerFormKey: test.formKey, createdBy: userId, createdAt: now, updatedAt: now };
  const stimuli = test.stimuli.map((stimulus): StimulusRecord => ({ _id: newId(), audioFileId: null, ...stimulus, ...owned }));
  const sections = test.sections.map((section) => ({
    ...section,
    questions: section.questions.map(({ skill, stimulus, ...question }, index): QuestionRecord => ({
      _id: newId(),
      questionKey: `${test.formKey}-${section.key}-${index + 1}`,
      version: 1,
      status: "draft",
      section: section.key,
      tolerance: 0,
      partialCredit: false,
      difficulty: 3,
      originNote: "",
      reviewedBy: null,
      skillTags: skill ? [skill] : [],
      stimulusId: stimulus === null ? null : (stimuli[stimulus]?._id ?? null),
      ...question,
      ...owned,
    })),
  }));
  return {
    stimuli,
    questions: sections.flatMap((section) => section.questions),
    form: {
      formKey: test.formKey,
      exam: test.exam,
      title: test.title,
      description: "",
      mode: "full" as const,
      sections: sections.map(({ key, title, minutes, questions }): FormSection => ({ key, title, minutes, questionIds: questions.map((question) => question._id), hardQuestionIds: [], routeFrom: null, thresholdPercent: 60, poolCount: 0 })),
      // Practice test 1 is free for every exam; later ones need access to that exam (owner, 24 Dec 2026).
      free: test.number === 1,
      beta: true,
      check: null,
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
    let unusedAudio: string[] = [];
    const existing = () => TestFormModel.findOne({ formKey: test.formKey }).lean();

    const save = (): Promise<Omit<UploadOutcome, "missingAudio">> =>
      withTransaction(async (session) => {
        const current = await existing().session(session);
        if (current?.contentHash && current.contentHash === contentHash) return { formId: current._id, outcome: "unchanged" };
        if (current && (!current.beta || current.status !== "draft")) {
          throw new AppError("INVALID_STATE", "A test with this form key has already been published, so it can't be changed. Give the new version its own form key.");
        }
        unusedAudio = [];
        let stimuli = records.stimuli;
        if (current) {
          // Recordings already added stay with their part, matched by name.
          const old = await StimulusModel.find({ ownerFormKey: test.formKey, audioFileId: op({ $ne: null }) }, { audioName: 1, audioFileId: 1 }).session(session).lean();
          const files = new Map(old.map((stimulus) => [stimulus.audioName, stimulus.audioFileId]));
          stimuli = stimuli.map((stimulus) => ({ ...stimulus, audioFileId: stimulus.audioName ? (files.get(stimulus.audioName) ?? null) : null }));
          const kept = new Set(stimuli.map((stimulus) => stimulus.audioFileId));
          unusedAudio = old.map((stimulus) => stimulus.audioFileId ?? "").filter((id) => !kept.has(id));
          // Claimed in this transaction, so it can't be published halfway through.
          await QuestionModel.deleteMany({ ownerFormKey: test.formKey }, { session });
          await StimulusModel.deleteMany({ ownerFormKey: test.formKey }, { session });
        }
        await StimulusModel.insertMany(stimuli, { session });
        await QuestionModel.insertMany(records.questions, { session });
        if (current) {
          await TestFormModel.updateOne({ _id: current._id, status: "draft" }, { $set: { ...records.form, createdAt: current.createdAt, createdBy: current.createdBy, contentHash } }, { session });
          return { formId: current._id, outcome: "replaced" };
        }
        const [created] = await TestFormModel.create([{ ...records.form, contentHash }], { session });
        return { formId: created?._id ?? "", outcome: "created" };
      });

    let result: Omit<UploadOutcome, "missingAudio">;
    try {
      result = await save();
    } catch (error) {
      // Two uploads of the same new test at once: the other one won, so this one compares with it.
      if (!(error instanceof mongoose.mongo.MongoServerError && error.code === 11000)) throw error;
      result = await save();
    }
    for (const id of unusedAudio) await deleteFile(id);
    if (result.outcome !== "unchanged") {
      await recordAudit({ actor: actorOf(user), action: "mock.practice_test_uploaded", targetType: "testForm", targetId: result.formId, meta: ctx.meta, after: { formKey: test.formKey, outcome: result.outcome } });
    }
    return { ...result, missingAudio: await missingAudioOf(test.formKey) };
  },
} satisfies GuardDefinition<typeof uploadSchema, UploadOutcome>;

const audioUploadSchema = z.object({ formId: z.uuid(), name: z.string().trim().toLowerCase().max(120), body: z.instanceof(Uint8Array) });

/** POST /api/v1/mock/practice-audio?formId=…&name=… with one MP3 as the body. The name says which Listening part it is. */
export const uploadPracticeAudioDefinition = {
  name: "mock.upload-practice-audio",
  access: { kind: "permission", permission: "mock:publish" },
  input: audioUploadSchema,
  rateLimit: { limit: 60, windowMs: 60 * 60_000 },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const form = await TestFormModel.findOne({ _id: input.formId, beta: true }).lean();
    if (!form) throw new AppError("NOT_FOUND", "Test not found.");
    const published = () => new AppError("INVALID_STATE", "This test has already been published, so its recordings can't be changed.");
    if (form.status !== "draft") throw published();
    const part = await StimulusModel.findOne({ ownerFormKey: form.formKey, audioName: input.name }).lean();
    if (!part) throw new AppError("VALIDATION_FAILED", "No Listening part in this test uses a file with that name. Check the file name.");
    if (input.body.length > MAX_MP3_BYTES) throw new AppError("FILE_TOO_LARGE", "Each recording can be up to 4 MB.");
    if (detectAudioType(input.body)?.mime !== "audio/mpeg") throw new AppError("VALIDATION_FAILED", "That isn't an MP3 file.");
    const fileId = await putFile(input.body, { ownerId: "mock-bank", kind: "mock-audio", contentType: "audio/mpeg" }, "listening.mp3");
    let saved = false;
    try {
      // Touches the draft in the same transaction, so publishing or replacing the test at the same moment can't mix with it.
      await withTransaction(async (session) => {
        const claimed = await TestFormModel.updateOne({ _id: form._id, status: "draft" }, { $set: { updatedAt: ctx.deps.clock.now() } }, { session });
        if (claimed.matchedCount === 0) throw published();
        const updated = await StimulusModel.updateOne({ _id: part._id }, { $set: { audioFileId: fileId, updatedAt: ctx.deps.clock.now() } }, { session });
        if (updated.matchedCount === 0) throw new AppError("INVALID_STATE", "The test was replaced while you were adding this. Try again.");
      });
      saved = true;
    } finally {
      if (!saved) await deleteFile(fileId);
    }
    if (part.audioFileId) await deleteFile(part.audioFileId);
    await recordAudit({ actor: actorOf(user), action: "mock.practice_audio_uploaded", targetType: "testForm", targetId: form._id, meta: ctx.meta, after: { part: part.title.split(":")[0] } });
    return { missingAudio: await missingAudioOf(form.formKey) };
  },
} satisfies GuardDefinition<typeof audioUploadSchema, { missingAudio: string[] }>;

const audioReadSchema = z.object({ stimulusId: z.uuid() });

/** GET /api/v1/mock/practice-audio?stimulusId=…: staff listen to a recording before publishing. */
export const previewPracticeAudioDefinition = {
  name: "mock.preview-practice-audio",
  access: { kind: "permission", permission: "mock:publish" },
  input: audioReadSchema,
  handler: async (input) => {
    const part = await StimulusModel.findOne({ _id: input.stimulusId, ownerFormKey: op({ $ne: null }) }, { audioFileId: 1 }).lean();
    const file = part?.audioFileId ? await readFile(part.audioFileId) : null;
    if (!file) throw new AppError("NOT_FOUND", "Recording not found.");
    return { bytes: file.bytes, contentType: file.contentType };
  },
} satisfies GuardDefinition<typeof audioReadSchema, { bytes: Uint8Array; contentType: string }>;

const checkSchema = z.object({
  formId: z.uuid(),
  /** null takes the check back. */
  check: z
    .object({
      name: z.string().trim().min(2, "Enter the checker's name").max(120),
      qualification: z.string().trim().min(2, "Enter their qualification").max(200),
      checkedOn: z.iso.date("Choose the date"),
    })
    .nullable(),
});

/**
 * "Mark as checked": records which teacher checked an uploaded test, before or after
 * it's published. It only changes the label: the test still gives no official score.
 */
export const setPracticeTestCheckDefinition = {
  name: "mock.practice-test-check",
  access: { kind: "permission", permission: "mock:publish" },
  input: checkSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    if (input.check && input.check.checkedOn > toLocalParts(now, DISPLAY_TIME_ZONE).date) throw new AppError("VALIDATION_FAILED", "The date can't be in the future.", [{ field: "checkedOn", code: "invalid", message: "The date can't be in the future." }]);
    const check: TeacherCheck | null = input.check ? { ...input.check, recordedBy: user.id, recordedAt: now } : null;
    const before = await withTransaction(async (session) => {
      const form = await TestFormModel.findOneAndUpdate({ _id: input.formId, beta: true }, { $set: { check, updatedAt: now } }, { session, projection: { formKey: 1, check: 1 } }).lean();
      if (!form) throw new AppError("NOT_FOUND", "Test not found.");
      const origin = check ? ("ai_reviewed" as const) : ("ai_unreviewed" as const);
      await QuestionModel.updateMany({ ownerFormKey: form.formKey }, { $set: { origin, updatedAt: now } }, { session });
      await StimulusModel.updateMany({ ownerFormKey: form.formKey }, { $set: { origin, updatedAt: now } }, { session });
      return form.check ?? null;
    });
    const summary = (value: TeacherCheck | null) => (value ? { checker: value.name, qualification: value.qualification, checkedOn: value.checkedOn } : { checker: null });
    await recordAudit({ actor: actorOf(user), action: check ? "mock.practice_test_checked" : "mock.practice_test_check_removed", targetType: "testForm", targetId: input.formId, meta: ctx.meta, before: summary(before), after: summary(check) });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof checkSchema, { ok: true }>;

export type PracticeTestPreview = {
  id: string;
  formKey: string;
  title: string;
  exam: FormRecord["exam"];
  free: boolean;
  status: FormRecord["status"];
  check: { name: string; qualification: string; checkedOn: string } | null;
  missingAudio: string[];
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
    exam: form.exam,
    free: form.free,
    status: form.status,
    check: form.check ? { name: form.check.name, qualification: form.check.qualification, checkedOn: form.check.checkedOn } : null,
    missingAudio: await missingAudioOf(form.formKey),
    sections: form.sections.map((section, index) => ({ key: section.key, title: section.title, minutes: section.minutes, questions: numberQuestions(section.questionIds.map((id) => byId.get(id)).filter((question) => question !== undefined), firstNumber(form.exam, form.sections, index)) })),
    stimuli,
    speaking: form.speaking,
  };
}

/** The label students see on an uploaded test; null once a teacher has checked it. */
export function studentLabel(form: Pick<FormRecord, "exam" | "check">): string | null {
  return form.check ? null : betaLabel(form.exam);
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
  label: string | null;
  exam: ExamKey;
  sections: { key: string; title: string; minutes: number; questions: number }[];
  hasSpeaking: boolean;
  attempt: { attemptId: string; status: ExamAttemptRecord["status"] } | null;
  speaking: { attemptId: string; status: SpeakingAttemptRecord["status"] } | null;
};

/** The student's page for one uploaded test they may take: where they are in it, and nothing from inside it. */
export async function getPracticeTestPage(user: SessionUser, formId: string, now: Date): Promise<PracticeTestPage | null> {
  const form = await findStartableForm(user.id, formId);
  if (!form?.beta || !(await canTakeTest(user.id, form, now))) return null;
  const freeKey = attemptKey(user.id, form.formKey);
  const [questions, attempt, speaking] = await Promise.all([
    QuestionModel.find({ ownerFormKey: form.formKey }, { type: 1, prompts: 1 }).lean(),
    ExamAttemptModel.findOne({ freeKey }, { status: 1 }).lean(),
    // A failed one gave its key back, so it can be started again.
    SpeakingAttemptModel.findOne({ userId: user.id, formId: form._id }, { status: 1, freeKey: 1 }).sort({ createdAt: -1 }).lean(),
  ]);
  const byId = new Map(questions.map((question) => [question._id, question]));
  const count = (ids: readonly string[]) => numberQuestions(ids.map((id) => byId.get(id)).filter((question) => question !== undefined)).reduce((sum, question) => sum + question.count, 0);
  return {
    id: form._id,
    title: form.title,
    label: studentLabel(form),
    exam: form.exam,
    sections: form.sections.map((section) => ({ key: section.key, title: section.title, minutes: section.minutes, questions: count(section.questionIds) })),
    hasSpeaking: form.speaking.length > 0,
    attempt: attempt ? { attemptId: attempt._id, status: attempt.status } : null,
    speaking: speaking && (speaking.freeKey || speaking.status === "failed") ? { attemptId: speaking._id, status: speaking.status } : null,
  };
}
