import "server-only";

import mongoose from "mongoose";
import { z } from "zod";

import { isForSale } from "@/features/payments/server/catalog";
import { consumeEntitlement, hasEntitlement } from "@/features/payments/server/entitlements";
import { SpeakingAttemptModel } from "@/features/speaking-ai/server/speaking.model";
import type { GuardDefinition } from "@/lib/access/guard";
import type { SessionUser } from "@/lib/auth/session";
import { op, withTransaction } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { hitRateLimit } from "@/lib/rate-limit/rate-limit";
import type { ServerDeps } from "@/lib/server-deps";
import { readFile } from "@/lib/storage/file-store";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "@/lib/time/clock";

import {
  AUDIO_TRIES,
  type ExamKey,
  type FormMode,
  type IntegrityType,
  MAX_ESSAY_CHARS,
  MAX_CHOICE_ANSWER,
  MAX_TEXT_ANSWER,
  PRACTICE_REPEATS_PER_DAY,
  PRACTICE_STARTS_PER_HOUR,
  type QuestionType,
  SAVE_GRACE_MS,
} from "../constants/engine.constants";
import { type BuiltChart, firstNumber, numberQuestions } from "../practice-test-file";
import { scoreQuestion } from "../scoring";
import { type AttemptSection, ExamAttemptModel, type ExamAttemptRecord, ExposureModel, type FormRecord, QuestionModel, type QuestionRecord, StimulusModel, type StimulusTable, TestFormModel } from "./engine.model";
import { submitAttempt } from "./grading";
import { attemptKey, canTakeTest, examScope, testAccessFor } from "./practice-access";
import { findStartableForm, startedBetaForms, studentLabel } from "./practice-tests";

type EngineDeps = Pick<ServerDeps, "env" | "clock" | "email">;

const sectionClosed = () => new AppError("SECTION_CLOSED", "This section's time is up. Your saved answers are kept.");

// ─── Catalogue (SRD 4.8 step 1) ────────────────────────────────────────────

export type CatalogueItem = {
  id: string;
  title: string;
  description: string;
  exam: ExamKey;
  mode: FormMode;
  free: boolean;
  /** An uploaded practice test: it has its own page. */
  beta: boolean;
  /** The beta label, until a teacher has checked it. */
  label: string | null;
  minutes: number;
  sections: string[];
  access: "free" | "premium" | "locked" | "used";
  openAttemptId: string | null;
  /** When this student's access to a later test ends; null when it's free or has no end. */
  accessUntil: string | null;
};

/**
 * Locked tests are left out until Premium mock tests are for sale, and locked
 * uploaded tests always. An unpublished or no longer open uploaded test stays for the
 * students who had started it, so they can finish.
 */
export async function listCatalogue(user: SessionUser, now: Date): Promise<CatalogueItem[]> {
  const started = [...(await startedBetaForms(user.id))];
  const [forms, open, usedFree, spoken, accessFor, forSale] = await Promise.all([
    TestFormModel.find({ $or: [{ status: "live" }, { status: "retired", beta: true, _id: op({ $in: started }) }] }).sort({ exam: 1, title: 1 }).lean(),
    ExamAttemptModel.find({ userId: user.id, status: "in_progress" }, { formId: 1 }).lean(),
    ExamAttemptModel.find({ userId: user.id, freeKey: op({ $ne: null }) }, { formKey: 1 }).lean(),
    SpeakingAttemptModel.find({ userId: user.id, formId: op({ $ne: null }), freeKey: op({ $ne: null }) }, { formId: 1 }).lean(),
    testAccessFor(user.id, now),
    isForSale(["mock_premium"], now),
  ]);
  const openByForm = new Map(open.map((attempt) => [attempt.formId, attempt._id]));
  const used = new Set(usedFree.map((attempt) => attempt.formKey));
  const speaking = new Set(spoken.map((attempt) => attempt.formId));
  const accessOf = (form: FormRecord, open: boolean): CatalogueItem["access"] => {
    if (used.has(form.formKey) && (form.free || form.beta)) return "used";
    if (form.free) return "free";
    return open || (form.beta && speaking.has(form._id)) ? "premium" : "locked";
  };
  const items = forms.map((form): CatalogueItem => {
    const access = form.free ? null : accessFor(form.exam);
    return {
    id: form._id,
    title: form.title,
    description: form.description,
    exam: form.exam,
    mode: form.mode,
    free: form.free,
    beta: Boolean(form.beta),
    label: form.beta ? studentLabel(form) : null,
    minutes: form.sections.reduce((sum, section) => sum + section.minutes, 0),
    sections: [...form.sections.map((section) => section.title), ...(form.speaking?.length ? ["Speaking"] : [])],
    access: accessOf(form, access !== null),
    openAttemptId: openByForm.get(form._id) ?? null,
    accessUntil: access?.until ? new Date(access.until.getTime() - 1).toISOString() : null,
    };
  });
  return items.filter((item) => (forSale && !item.beta) || item.access !== "locked" || item.openAttemptId !== null);
}

// ─── Starting (MOCK-08, MOCK-10) ───────────────────────────────────────────

/** MOCK-10: random live questions from a section's pool, skipping ones seen too often today. */
async function drawPractice(userId: string, exam: ExamKey, section: string, count: number, now: Date): Promise<string[]> {
  const day = now.toISOString().slice(0, 10);
  const pool = await QuestionModel.aggregate<{ _id: string; questionKey: string }>([
    { $match: { exam, section, status: "live", ownerFormKey: null, type: op({ $ne: "essay" }) } },
    { $sample: { size: count * 4 } },
    { $project: { _id: 1, questionKey: 1 } },
  ]);
  const chosen: string[] = [];
  for (const question of pool) {
    if (chosen.length >= count) break;
    const exposureId = `${userId}:${question.questionKey}:${day}`;
    const seen = await ExposureModel.findOneAndUpdate(
      { _id: exposureId, count: op({ $lt: PRACTICE_REPEATS_PER_DAY }) },
      { $inc: { count: 1 }, $setOnInsert: { userId, expiresAt: new Date(now.getTime() + 2 * DAY_MS) } },
      { upsert: true, returnDocument: "after" },
    ).catch((error: unknown) => {
      // At the limit: the conditional upsert collides with the existing row.
      if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) return null;
      throw error;
    });
    if (seen) chosen.push(question._id);
  }
  if (chosen.length === 0) throw new AppError("RATE_LIMITED", "You've practised these questions a lot today. Come back tomorrow for more.");
  return chosen;
}

const startSchema = z.object({ formId: z.uuid() });

/**
 * SRD 4.8 step 2: starts (or resumes) an attempt. Free forms and uploaded tests
 * allow one attempt per person; tests that aren't free need mock_premium for that
 * exam, used atomically (MOCK-08). The first
 * section's deadline is set on the server (MOCK-03).
 */
export const startAttemptDefinition = {
  name: "mock.start",
  access: { kind: "authenticated" },
  input: startSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const form = await findStartableForm(user.id, input.formId);
    if (!form || form.sections.length === 0) throw new AppError("NOT_FOUND", "This test isn't available.");
    const open = await ExamAttemptModel.findOne({ openKey: `${user.id}:${form._id}` }, { _id: 1 }).lean();
    if (open) return { attemptId: open._id };

    const now = ctx.deps.clock.now();
    if (form.mode === "practice") {
      const limited = await hitRateLimit("mock.practice-start.user", user.id, { limit: PRACTICE_STARTS_PER_HOUR, windowMs: HOUR_MS }, ctx.deps.clock);
      if (!limited.allowed) throw new AppError("RATE_LIMITED", "Too many practice sets in a short time. Take a break and try again later.");
    }
    if (!(await canTakeTest(user.id, form, now))) {
      throw new AppError("ENTITLEMENT_REQUIRED", !form.beta && (await isForSale(["mock_premium"], now)) ? "This test is part of Premium mock tests." : "This test isn't available yet.");
    }

    const sections: AttemptSection[] = [];
    for (const [index, section] of form.sections.entries()) {
      const questionIds = form.mode === "practice" ? await drawPractice(user.id, form.exam, section.key, section.poolCount, now) : section.routeFrom ? [] : section.questionIds;
      sections.push({
        key: section.key,
        title: section.title,
        questionIds,
        variant: "standard",
        startedAt: index === 0 ? now : null,
        deadlineAt: index === 0 ? new Date(now.getTime() + section.minutes * MINUTE_MS) : null,
        lockedAt: null,
        minutes: section.minutes,
      });
    }

    try {
      const attemptId = await withTransaction(async (session) => {
        const [created] = await ExamAttemptModel.create(
          [
            {
              userId: user.id,
              formId: form._id,
              formKey: form.formKey,
              exam: form.exam,
              mode: form.mode,
              beta: Boolean(form.beta),
              status: "in_progress",
              currentSection: 0,
              sections,
              answers: [],
              openKey: `${user.id}:${form._id}`,
              freeKey: form.free || form.beta ? attemptKey(user.id, form.formKey) : null,
              entitlementId: null,
              integrity: [],
              audio: [],
              sessionIds: [user.sessionId],
              result: null,
              submittedAt: null,
              createdAt: now,
              updatedAt: now,
            },
          ],
          { session },
        );
        if (!created) throw new Error("Attempt not created");
        // Without live access they had started this test's Speaking, so there's nothing to use up.
        if (!form.free && (await hasEntitlement(user.id, "mock_premium", now, examScope(form.exam)))) {
          const { entitlementId } = await consumeEntitlement(user.id, "mock_premium", now, session, examScope(form.exam));
          await ExamAttemptModel.updateOne({ _id: created._id }, { $set: { entitlementId } }, { session });
        }
        return created._id;
      });
      return { attemptId };
    } catch (error) {
      if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
        const again = await ExamAttemptModel.findOne({ openKey: `${user.id}:${form._id}` }, { _id: 1 }).lean();
        if (again) return { attemptId: again._id };
        throw new AppError("BUSINESS_RULE_VIOLATION", form.beta ? "You've already used your attempt at this test." : "You've already used your free attempt at this test.");
      }
      throw error;
    }
  },
} satisfies GuardDefinition<typeof startSchema, { attemptId: string }>;

// ─── Sections and deadlines (MOCK-03, SRD 4.8 step 5) ──────────────────────

/** MOCK-12: share of objective marks scored in a section (for routing). */
async function sectionPercent(attempt: ExamAttemptRecord, sectionKey: string): Promise<number> {
  const section = attempt.sections.find((candidate) => candidate.key === sectionKey);
  if (!section || section.questionIds.length === 0) return 0;
  const questions = await QuestionModel.find({ _id: op({ $in: section.questionIds }) }).lean();
  const answers = new Map(attempt.answers.map((answer) => [answer.questionId, answer.value]));
  let got = 0;
  let max = 0;
  for (const question of questions) {
    if (question.type === "essay") continue;
    max += question.marks;
    got += scoreQuestion(question, answers.get(question._id));
  }
  return max === 0 ? 0 : (got / max) * 100;
}

/**
 * Locks the current section and opens the next one (choosing its adaptive
 * variant), or submits the attempt after the last. Conditional on the section
 * index, so two callers can't advance twice. `startsAt` is when the next section's
 * clock starts.
 */
export async function advanceSection(attempt: ExamAttemptRecord, now: Date, deps: EngineDeps, startsAt: Date = now): Promise<ExamAttemptRecord> {
  const index = attempt.currentSection;
  const nextIndex = index + 1;
  const form = await TestFormModel.findById(attempt.formId).lean();
  const nextSpec = form?.sections[nextIndex];
  const next = attempt.sections[nextIndex];
  if (!next || !nextSpec) {
    const locked = await ExamAttemptModel.findOneAndUpdate(
      { _id: attempt._id, status: "in_progress", currentSection: index },
      { $set: { [`sections.${index}.lockedAt`]: now, updatedAt: now } },
      { returnDocument: "after" },
    ).lean<ExamAttemptRecord>();
    if (!locked) return (await ExamAttemptModel.findById(attempt._id).lean<ExamAttemptRecord>()) ?? attempt;
    await submitAttempt(locked, now, deps);
    return (await ExamAttemptModel.findById(attempt._id).lean<ExamAttemptRecord>()) ?? locked;
  }
  let questionIds = next.questionIds;
  let variant: "standard" | "hard" = "standard";
  if (nextSpec.routeFrom) {
    const percent = await sectionPercent(attempt, nextSpec.routeFrom);
    variant = percent >= nextSpec.thresholdPercent && nextSpec.hardQuestionIds.length > 0 ? "hard" : "standard";
    questionIds = variant === "hard" ? nextSpec.hardQuestionIds : nextSpec.questionIds;
  }
  const updated = await ExamAttemptModel.findOneAndUpdate(
    { _id: attempt._id, status: "in_progress", currentSection: index },
    {
      $set: {
        [`sections.${index}.lockedAt`]: now,
        [`sections.${nextIndex}.questionIds`]: questionIds,
        [`sections.${nextIndex}.variant`]: variant,
        [`sections.${nextIndex}.startedAt`]: startsAt,
        [`sections.${nextIndex}.deadlineAt`]: new Date(startsAt.getTime() + next.minutes * MINUTE_MS),
        currentSection: nextIndex,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  ).lean<ExamAttemptRecord>();
  return updated ?? (await ExamAttemptModel.findById(attempt._id).lean<ExamAttemptRecord>()) ?? attempt;
}

/** Advances every section whose deadline (plus grace) has passed. Used on every read and by the job. */
export async function settleDeadlines(attempt: ExamAttemptRecord, now: Date, deps: EngineDeps): Promise<ExamAttemptRecord> {
  let current = attempt;
  for (let guard = 0; guard < 10 && current.status === "in_progress"; guard += 1) {
    const section = current.sections[current.currentSection];
    if (!section?.deadlineAt || now.getTime() <= section.deadlineAt.getTime() + SAVE_GRACE_MS) break;
    // A beta test's clock never stops: the next section starts when this one ended, even if nobody was looking.
    current = await advanceSection(current, now, deps, current.beta ? section.deadlineAt : now);
  }
  return current;
}

async function ownAttempt(user: SessionUser, attemptId: string): Promise<ExamAttemptRecord> {
  const attempt = await ExamAttemptModel.findOne({ _id: attemptId, userId: user.id }).lean<ExamAttemptRecord>();
  if (!attempt) throw new AppError("NOT_FOUND", "Attempt not found.");
  return attempt;
}

// ─── Candidate view (MOCK-02) ──────────────────────────────────────────────

export type CandidateQuestion = {
  id: string;
  type: QuestionType;
  stem: string;
  heading: string;
  options: string[];
  prompts: string[];
  /** Blanks: each row's own choices. */
  rowOptions: string[][];
  stimulusId: string | null;
  minWords: number | null;
};

/** Where a recording is: not started, started (it carries on from `position`, in seconds) or played. */
export type CandidateAudio = { state: "ready" | "started" | "played"; position: number };
export type CandidateStimulus = { id: string; title: string; kind: string; paragraphs: string[]; audio: CandidateAudio | null; intro: string; table: StimulusTable | null; chart: BuiltChart | null };

export type CandidateView = {
  attemptId: string;
  title: string;
  exam: ExamKey;
  mode: FormMode;
  beta: boolean;
  label: string | null;
  formId: string;
  status: ExamAttemptRecord["status"];
  sections: { key: string; title: string; state: "done" | "current" | "upcoming" }[];
  current: {
    key: string;
    title: string;
    index: number;
    minutes: number;
    isLast: boolean;
    deadlineAt: string;
    serverNow: string;
    /** `number` and `count`: exam numbering, where a matching question covers several numbers. */
    questions: (CandidateQuestion & { number: number; count: number })[];
    stimuli: CandidateStimulus[];
    answers: Record<string, { value: string | string[]; seq: number }>;
  } | null;
};

/** Only what a candidate may see: no answers, explanations, difficulty or tags (MOCK-02). */
export function toCandidateQuestion(question: QuestionRecord): CandidateQuestion {
  return { id: question._id, type: question.type, stem: question.stem, heading: question.heading ?? "", options: question.options, prompts: question.prompts, rowOptions: question.rowOptions ?? [], stimulusId: question.stimulusId, minWords: question.minWords };
}

function audioState(attempt: ExamAttemptRecord, stimulusId: string): CandidateAudio {
  const play = attempt.audio?.find((candidate) => candidate.stimulusId === stimulusId);
  return { state: play?.endedAt ? "played" : play?.startedAt ? "started" : "ready", position: play?.position ?? 0 };
}

export async function getCandidateView(user: SessionUser, attemptId: string, deps: EngineDeps): Promise<CandidateView> {
  const now = deps.clock.now();
  const attempt = await settleDeadlines(await ownAttempt(user, attemptId), now, deps);
  const form = await TestFormModel.findById(attempt.formId, { title: 1, exam: 1, check: 1 }).lean();
  const sections = attempt.sections.map((section, index) => ({
    key: section.key,
    title: section.title,
    state: (attempt.status !== "in_progress" || index < attempt.currentSection ? "done" : index === attempt.currentSection ? "current" : "upcoming") as "done" | "current" | "upcoming",
  }));
  const base = { attemptId: attempt._id, title: form?.title ?? "Practice test", exam: attempt.exam, mode: attempt.mode, beta: Boolean(attempt.beta), label: attempt.beta && form ? studentLabel(form) : null, formId: attempt.formId, status: attempt.status, sections };
  const section = attempt.sections[attempt.currentSection];
  if (attempt.status !== "in_progress" || !section?.deadlineAt) return { ...base, current: null };
  const questions = await QuestionModel.find({ _id: op({ $in: section.questionIds }) }).lean<QuestionRecord[]>();
  const ordered = section.questionIds.map((id) => questions.find((question) => question._id === id)).filter((question): question is QuestionRecord => Boolean(question));
  const stimulusIds = [...new Set(ordered.map((question) => question.stimulusId).filter((id): id is string => id !== null))];
  const stimuli = await StimulusModel.find({ _id: op({ $in: stimulusIds }) }).lean();
  const answers = Object.fromEntries(
    attempt.answers.filter((answer) => section.questionIds.includes(answer.questionId)).map((answer) => [answer.questionId, { value: answer.value, seq: answer.seq }]),
  );
  return {
    ...base,
    current: {
      key: section.key,
      title: section.title,
      index: attempt.currentSection,
      minutes: section.minutes,
      isLast: attempt.currentSection === attempt.sections.length - 1,
      deadlineAt: section.deadlineAt.toISOString(),
      serverNow: now.toISOString(),
      questions: numberQuestions(ordered.map(toCandidateQuestion), attempt.beta ? firstNumber(attempt.exam, attempt.sections, attempt.currentSection) : 1),
      stimuli: stimuli.sort((a, b) => stimulusIds.indexOf(a._id) - stimulusIds.indexOf(b._id)).map((stimulus) => ({ id: stimulus._id, title: stimulus.title, kind: stimulus.kind, paragraphs: stimulus.kind === "audio" ? [] : stimulus.text.split(/\n\s*\n/).filter(Boolean), audio: stimulus.audioFileId ? audioState(attempt, stimulus._id) : null, intro: stimulus.intro ?? "", chart: stimulus.chart ? { title: stimulus.chart.title, labels: stimulus.chart.labels, values: stimulus.chart.values } : null, table: stimulus.table ? { note: stimulus.table.note, columns: stimulus.table.columns, rows: stimulus.table.rows } : null })),
      answers,
    },
  };
}

// ─── Autosave (MOCK-03, MOCK-04) ───────────────────────────────────────────

const saveSchema = z.object({
  attemptId: z.uuid(),
  questionId: z.uuid(),
  value: z.union([z.string().max(MAX_ESSAY_CHARS), z.array(z.string().max(MAX_ESSAY_CHARS)).max(12)]),
  seq: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
});

/** Essays with a choice of titles save [title, text]. */
function validValue({ type, options }: Pick<QuestionRecord, "type" | "options">, value: string | string[]): boolean {
  if (type === "essay" && options.length > 0) return Array.isArray(value) && value.length === 2 && options.includes(value[0] ?? "");
  if (type === "multiple_choice" || type === "matching" || type === "blanks") return Array.isArray(value) && value.every((item) => item.length <= MAX_CHOICE_ANSWER);
  if (Array.isArray(value)) return false;
  if (type === "essay") return true;
  return value.length <= (type === "single_choice" ? MAX_CHOICE_ANSWER : MAX_TEXT_ANSWER);
}

/**
 * Saves one answer. Rejected after the section deadline plus grace (409).
 * A save with an older sequence number than the stored one is ignored, so a
 * delayed request can't overwrite a newer answer (MOCK-04).
 */
export const saveAnswerDefinition = {
  name: "mock.save-answer",
  access: { kind: "authenticated" },
  input: saveSchema,
  rateLimit: { limit: 3000, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const attempt = await ownAttempt(user, input.attemptId);
    if (attempt.status !== "in_progress") throw sectionClosed();
    const section = attempt.sections[attempt.currentSection];
    if (!section?.deadlineAt || !section.questionIds.includes(input.questionId)) throw new AppError("NOT_FOUND", "That question isn't in the current section.");
    if (now.getTime() > section.deadlineAt.getTime() + SAVE_GRACE_MS) {
      await settleDeadlines(attempt, now, ctx.deps);
      throw sectionClosed();
    }
    const question = await QuestionModel.findById(input.questionId, { type: 1, options: 1 }).lean();
    if (!question || !validValue(question, input.value)) throw new AppError("VALIDATION_FAILED", "That answer isn't the right shape for this question.");

    const value = question.type === "essay" ? input.value : Array.isArray(input.value) ? input.value.map((item) => item.trim()) : input.value.trim();
    const open = { _id: attempt._id, status: "in_progress" as const, currentSection: attempt.currentSection };
    const updated = await ExamAttemptModel.updateOne(
      { ...open, answers: op({ $elemMatch: { questionId: input.questionId, seq: { $lt: input.seq } } }) },
      { $set: { "answers.$.value": value, "answers.$.seq": input.seq, "answers.$.savedAt": now, updatedAt: now }, $addToSet: { sessionIds: user.sessionId } },
    );
    if (updated.modifiedCount === 0) {
      await ExamAttemptModel.updateOne(
        { ...open, answers: op({ $not: { $elemMatch: { questionId: input.questionId } } }) },
        { $push: { answers: { questionId: input.questionId, value, seq: input.seq, firstSavedAt: now, savedAt: now } }, $addToSet: { sessionIds: user.sessionId }, $set: { updatedAt: now } },
      );
    }
    const stored = await ExamAttemptModel.findById(attempt._id, { answers: 1, sessionIds: 1, integrity: 1 }).lean();
    // MOCK-09: answers coming from a second session are flagged once.
    if (stored && stored.sessionIds.length > 1 && !stored.integrity.some((entry) => entry.type === "multiple_sessions")) {
      await ExamAttemptModel.updateOne({ _id: attempt._id }, { $push: { integrity: { type: "multiple_sessions", at: now, detail: `${stored.sessionIds.length} sessions` } } });
    }
    const saved = stored?.answers.find((answer) => answer.questionId === input.questionId);
    return { seq: saved?.seq ?? input.seq, deadlineAt: section.deadlineAt.toISOString() };
  },
} satisfies GuardDefinition<typeof saveSchema, { seq: number; deadlineAt: string }>;

const batchSchema = z.object({
  attemptId: z.uuid(),
  answers: z.array(z.object({ questionId: z.uuid(), value: saveSchema.shape.value, seq: saveSchema.shape.seq })).min(1).max(100),
});

/**
 * MOCK-04 / SRD 5.6: answers saved while offline arrive together. Each one goes
 * through the single-save rules (deadline, shape, older sequence numbers
 * ignored), so replaying the same batch is harmless (idempotent).
 */
export const saveAnswersBatchDefinition = {
  name: "mock.save-answers",
  access: { kind: "authenticated" },
  input: batchSchema,
  rateLimit: { limit: 600, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const saved: { questionId: string; seq: number }[] = [];
    for (const answer of input.answers) {
      const result = await saveAnswerDefinition.handler({ attemptId: input.attemptId, ...answer }, ctx);
      saved.push({ questionId: answer.questionId, seq: result.seq });
    }
    return { saved };
  },
} satisfies GuardDefinition<typeof batchSchema, { saved: { questionId: string; seq: number }[] }>;

/** `section`: the section on the student's screen, so a late click can't close the one after it. */
const finishSchema = z.object({ attemptId: z.uuid(), section: z.number().int().min(0).max(20).optional() });

/** The student ends the current section early; it locks and can't be reopened (SRD 4.8 step 5). */
export const finishSectionDefinition = {
  name: "mock.finish-section",
  access: { kind: "authenticated" },
  input: finishSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const attempt = await settleDeadlines(await ownAttempt(user, input.attemptId), now, ctx.deps);
    if (attempt.status !== "in_progress" || (input.section !== undefined && input.section !== attempt.currentSection)) return { status: attempt.status };
    const next = await advanceSection(attempt, now, ctx.deps);
    return { status: next.status };
  },
} satisfies GuardDefinition<typeof finishSchema, { status: ExamAttemptRecord["status"] }>;

const integritySchema = z.object({ attemptId: z.uuid(), type: z.enum(["tab_hidden", "paste"]), detail: z.string().trim().max(200) });

/** MOCK-09: the browser reports tab switches and pastes; staff see them, nothing is blocked. */
export const recordIntegrityDefinition = {
  name: "mock.integrity",
  access: { kind: "authenticated" },
  input: integritySchema,
  rateLimit: { limit: 600, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const entry: { type: IntegrityType; at: Date; detail: string } = { type: input.type, at: ctx.deps.clock.now(), detail: input.detail };
    await ExamAttemptModel.updateOne(
      { _id: input.attemptId, userId: user.id, status: "in_progress", "integrity.199": op({ $exists: false }) },
      { $push: { integrity: entry } },
    );
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof integritySchema, { ok: true }>;

// ─── Listening audio (SRD 4.8 step 3) ──────────────────────────────────────

/** `play`: a new id for each press of Play. The browser may ask for the same file in several pieces with one id. */
const mediaSchema = z.object({ attemptId: z.uuid(), stimulusId: z.uuid(), play: z.uuid() });

/** Lets this press of Play use the recording, if it hasn't finished and there are tries left. */
async function claimPlay(attemptId: string, stimulusId: string, play: string): Promise<boolean> {
  const known = () => ExamAttemptModel.exists({ _id: attemptId, audio: op({ $elemMatch: { stimulusId, endedAt: null, plays: play } }) });
  if (await known()) return true;
  await ExamAttemptModel.updateOne({ _id: attemptId, audio: op({ $not: { $elemMatch: { stimulusId } } }) }, { $push: { audio: { stimulusId, plays: [], startedAt: null, endedAt: null, position: 0 } } });
  const claimed = await ExamAttemptModel.updateOne(
    { _id: attemptId, audio: op({ $elemMatch: { stimulusId, endedAt: null, plays: { $ne: play }, [`plays.${AUDIO_TRIES - 1}`]: { $exists: false } } }) },
    { $push: { "audio.$.plays": play } },
  );
  // Two pieces of the same press at once: the other one claimed it.
  return claimed.modifiedCount === 1 || Boolean(await known());
}

/**
 * GET /api/v1/mock/media: audio for the current section of the caller's open
 * attempt only. In a full test each recording plays once; asking for it isn't
 * playing it, so a recording that fails to start can be tried again.
 */
export const mediaDefinition = {
  name: "mock.media",
  access: { kind: "authenticated" },
  input: mediaSchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const attempt = await settleDeadlines(await ownAttempt(user, input.attemptId), ctx.deps.clock.now(), ctx.deps);
    const section = attempt.sections[attempt.currentSection];
    if (attempt.status !== "in_progress" || !section) throw new AppError("NOT_FOUND", "Not available.");
    const used = await QuestionModel.exists({ _id: op({ $in: section.questionIds }), stimulusId: input.stimulusId });
    const stimulus = used ? await StimulusModel.findById(input.stimulusId, { audioFileId: 1 }).lean() : null;
    if (!stimulus?.audioFileId) throw new AppError("NOT_FOUND", "Not available.");
    if (attempt.mode === "full" && !(await claimPlay(attempt._id, input.stimulusId, input.play))) throw new AppError("FORBIDDEN", "Each recording plays once.");
    const file = await readFile(stimulus.audioFileId);
    if (!file) throw new AppError("NOT_FOUND", "Not available.");
    return { bytes: file.bytes, contentType: file.contentType };
  },
} satisfies GuardDefinition<typeof mediaSchema, { bytes: Uint8Array; contentType: string }>;

const audioEventSchema = z.object({ ...mediaSchema.shape, event: z.enum(["playing", "ended"]), position: z.number().min(0).max(7200) });

/**
 * The player says that a recording really started, where it is now, and when it
 * ended. The place only moves forward, so a refresh carries on from about there.
 */
export const audioEventDefinition = {
  name: "mock.audio-event",
  access: { kind: "authenticated" },
  input: audioEventSchema,
  rateLimit: { limit: 3000, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const now = ctx.deps.clock.now();
    const own = { _id: input.attemptId, userId: user.id, status: "in_progress" as const };
    const track = { stimulusId: input.stimulusId, plays: input.play, endedAt: null };
    // Started: the earlier tries no longer count, and their ids stop working.
    await ExamAttemptModel.updateOne({ ...own, audio: op({ $elemMatch: { ...track, startedAt: null } }) }, { $set: { "audio.$.startedAt": now, "audio.$.plays": [input.play] } });
    await ExamAttemptModel.updateOne({ ...own, audio: op({ $elemMatch: track }) }, { $max: { "audio.$.position": input.position }, ...(input.event === "ended" ? { $set: { "audio.$.endedAt": now } } : {}) });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof audioEventSchema, { ok: true }>;

const replaySchema = z.object({ attemptId: z.uuid(), stimulusId: z.uuid() });

/** GET /api/v1/mock/replay: a recording from the caller's own practice test, once it's handed in. */
export const replayDefinition = {
  name: "mock.replay",
  access: { kind: "authenticated" },
  input: replaySchema,
  handler: async (input, ctx) => {
    const user = ctx.user;
    if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
    const attempt = await ownAttempt(user, input.attemptId);
    if (attempt.status === "in_progress" || !attempt.beta) throw new AppError("NOT_FOUND", "Not available.");
    const used = await QuestionModel.exists({ _id: op({ $in: attempt.sections.flatMap((section) => section.questionIds) }), stimulusId: input.stimulusId });
    const stimulus = used ? await StimulusModel.findById(input.stimulusId, { audioFileId: 1 }).lean() : null;
    const file = stimulus?.audioFileId ? await readFile(stimulus.audioFileId) : null;
    if (!file) throw new AppError("NOT_FOUND", "Not available.");
    return { bytes: file.bytes, contentType: file.contentType };
  },
} satisfies GuardDefinition<typeof replaySchema, { bytes: Uint8Array; contentType: string }>;
