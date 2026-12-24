import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import {
  ATTEMPT_STATUSES,
  type AttemptStatus,
  EXAM_LIST,
  type ExamKey,
  type FormMode,
  type IntegrityType,
  ORIGIN_LIST,
  type Origin,
  QUESTION_STATUSES,
  QUESTION_TYPE_LIST,
  type QuestionStatus,
  type QuestionType,
} from "../constants/engine.constants";
import type { BuiltChart, ScriptLine } from "../practice-test-file";
import type { AnswerValue, ScaleRow } from "../scoring";

/**
 * MOCK-01: one version of a question. A live version is never edited: editing
 * creates the next version as a draft, and attempts keep the exact version id.
 */
export type QuestionRecord = {
  _id: string;
  questionKey: string;
  version: number;
  status: QuestionStatus;
  exam: ExamKey;
  section: string;
  type: QuestionType;
  stem: string;
  /** Uploaded tests: instructions shown once, above the first question of a group. */
  heading: string;
  options: string[];
  /** Matching: the prompts to match (answers align with these). */
  prompts: string[];
  /** Blanks: each row's own choices, in the order of `prompts`. */
  rowOptions: string[][];
  /** UCAT Situational Judgement: half a mark next to the right answer, on the same side of the scale. */
  halfForNeighbour: boolean;
  /** Server only (MOCK-02). */
  answer: string[];
  tolerance: number;
  marks: number;
  partialCredit: boolean;
  explanation: string;
  skillTags: string[];
  difficulty: number;
  /** Shared passage, audio or data set. */
  stimulusId: string | null;
  /** Essays: the minimum words before the under-length penalty. */
  minWords: number | null;
  /** Essays: which rubric to grade with, e.g. "ielts_task2". */
  rubric: string | null;
  origin: Origin;
  originNote: string;
  /** Belongs to one uploaded test: never offered to authors, practice sets or other tests. */
  ownerFormKey: string | null;
  createdBy: string;
  reviewedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const questionSchema = new Schema<QuestionRecord>(
  {
    _id: ID_FIELD,
    questionKey: { type: String, required: true },
    version: { type: Number, required: true },
    status: { type: String, required: true, enum: QUESTION_STATUSES },
    exam: { type: String, required: true, enum: EXAM_LIST },
    section: { type: String, required: true },
    type: { type: String, required: true, enum: QUESTION_TYPE_LIST },
    stem: { type: String, required: true },
    heading: { type: String, default: "" },
    options: { type: [String], default: [] },
    prompts: { type: [String], default: [] },
    rowOptions: { type: [[String]], default: [] },
    halfForNeighbour: { type: Boolean, default: false },
    answer: { type: [String], default: [] },
    tolerance: { type: Number, default: 0 },
    marks: { type: Number, required: true, default: 1 },
    partialCredit: { type: Boolean, default: false },
    explanation: { type: String, default: "" },
    skillTags: { type: [String], default: [] },
    difficulty: { type: Number, required: true, default: 3 },
    stimulusId: { type: String, default: null },
    minWords: { type: Number, default: null },
    rubric: { type: String, default: null },
    origin: { type: String, required: true, enum: ORIGIN_LIST },
    originNote: { type: String, default: "" },
    ownerFormKey: { type: String, default: null },
    createdBy: { type: String, required: true },
    reviewedBy: { type: String, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "questions", versionKey: false, strict: true },
);
questionSchema.index({ questionKey: 1, version: 1 }, { unique: true });
questionSchema.index({ exam: 1, section: 1, status: 1 });
questionSchema.index({ status: 1, updatedAt: -1 });

export const QuestionModel = defineModel<QuestionRecord>("Question", questionSchema);

export type StimulusTable = { note: string; columns: string[]; rows: string[][] };

/** A passage, audio track or data set shared by several questions. */
export type StimulusRecord = {
  _id: string;
  exam: ExamKey;
  title: string;
  kind: "passage" | "audio" | "data";
  /** Passage or data text, or a listening transcript (paragraphs separated by blank lines). */
  text: string;
  /** Audio file in the private store (served through the attempt only). */
  audioFileId: string | null;
  /** Data sets: shown as a table (its caption is the title). */
  table: StimulusTable | null;
  /** Data sets: a simple bar chart. */
  chart: BuiltChart | null;
  /** Uploaded Listening parts: the MP3 file this part needs, matched by name. */
  audioName: string | null;
  /** Uploaded Listening parts: what the student reads before pressing Play. */
  intro: string;
  /** Uploaded Listening parts: the script. Server only until the test is submitted. */
  script: ScriptLine[];
  origin: Origin;
  ownerFormKey: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

const stimulusSchema = new Schema<StimulusRecord>(
  {
    _id: ID_FIELD,
    exam: { type: String, required: true, enum: EXAM_LIST },
    // Uploaded tests have passages without a title.
    title: { type: String, default: "" },
    kind: { type: String, required: true, enum: ["passage", "audio", "data"] },
    text: { type: String, default: "" },
    audioFileId: { type: String, default: null },
    table: { type: new Schema<StimulusTable>({ note: String, columns: [String], rows: [[String]] }, { _id: false }), default: null },
    chart: { type: new Schema<BuiltChart>({ title: String, labels: [String], values: [Number] }, { _id: false }), default: null },
    audioName: { type: String, default: null },
    intro: { type: String, default: "" },
    script: { type: [new Schema<ScriptLine>({ speaker: String, text: String, seconds: Number }, { _id: false })], default: [] },
    ownerFormKey: { type: String, default: null },
    origin: { type: String, required: true, enum: ORIGIN_LIST },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "stimuli", versionKey: false, strict: true },
);

export const StimulusModel = defineModel<StimulusRecord>("Stimulus", stimulusSchema);

/**
 * A test form (blueprint and paper together): its sections in order with time
 * limits. A full mock lists its question version ids; a practice set draws
 * from a pool at start (MOCK-10). A section can be adaptive (MOCK-12): it has
 * an easier and a harder set and picks one from an earlier section's result.
 */
export type FormSection = {
  key: string;
  title: string;
  minutes: number;
  questionIds: string[];
  /** MOCK-12: harder set, used when the routing section scores at least `thresholdPercent`. */
  hardQuestionIds: string[];
  routeFrom: string | null;
  thresholdPercent: number;
  /** Practice: draw this many live questions from the exam section's pool instead. */
  poolCount: number;
};

export type TeacherCheck = { name: string; qualification: string; checkedOn: string; recordedBy: string; recordedAt: Date };

/** One part of an uploaded test's own Speaking test, in order. */
export type FormSpeakingPart = { part: 1 | 2 | 3; topic: string; questions: string[]; points: string[] };

export type FormRecord = {
  _id: string;
  formKey: string;
  exam: ExamKey;
  title: string;
  description: string;
  mode: FormMode;
  sections: FormSection[];
  /** MOCK-08: one free attempt per person (the sample); otherwise mock_premium is needed. */
  free: boolean;
  /**
   * An uploaded practice test: no official score, band or percentile, and nothing saved to the
   * profile. This stays true after a teacher has checked it (`check` only changes the label).
   */
  beta: boolean;
  /** Who checked an uploaded test. Staff only: students just stop seeing the beta label. */
  check: TeacherCheck | null;
  /** The test's own Speaking parts, used together. Empty for every other form. */
  speaking: FormSpeakingPart[];
  /** Uploaded tests: a fingerprint of the content, so the same file twice changes nothing. */
  contentHash: string | null;
  status: "draft" | "live" | "retired";
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

const formSectionSchema = new Schema<FormSection>(
  {
    key: { type: String, required: true },
    title: { type: String, required: true },
    minutes: { type: Number, required: true },
    questionIds: { type: [String], default: [] },
    hardQuestionIds: { type: [String], default: [] },
    routeFrom: { type: String, default: null },
    thresholdPercent: { type: Number, default: 60 },
    poolCount: { type: Number, default: 0 },
  },
  { _id: false },
);

const formSchema = new Schema<FormRecord>(
  {
    _id: ID_FIELD,
    formKey: { type: String, required: true },
    exam: { type: String, required: true, enum: EXAM_LIST },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    mode: { type: String, required: true, enum: ["full", "practice"] },
    sections: { type: [formSectionSchema], default: [] },
    free: { type: Boolean, required: true, default: false },
    beta: { type: Boolean, default: false },
    check: { type: new Schema<TeacherCheck>({ name: String, qualification: String, checkedOn: String, recordedBy: String, recordedAt: Date }, { _id: false }), default: null },
    speaking: { type: [new Schema<FormSpeakingPart>({ part: Number, topic: String, questions: [String], points: [String] }, { _id: false })], default: [] },
    contentHash: { type: String, default: null },
    status: { type: String, required: true, enum: ["draft", "live", "retired"] },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "testForms", versionKey: false, strict: true },
);
formSchema.index({ formKey: 1 }, { unique: true });
formSchema.index({ status: 1, exam: 1 });

export const TestFormModel = defineModel<FormRecord>("TestForm", formSchema);

/** MOCK-06: a versioned raw → reported score table for one exam section. */
export type ScaleRecord = {
  _id: string;
  exam: ExamKey;
  section: string;
  version: number;
  rows: ScaleRow[];
  sourceNote: string;
  active: boolean;
  createdBy: string;
  createdAt: Date;
};

const scaleSchema = new Schema<ScaleRecord>(
  {
    _id: ID_FIELD,
    exam: { type: String, required: true, enum: EXAM_LIST },
    section: { type: String, required: true },
    version: { type: Number, required: true },
    rows: { type: [new Schema<ScaleRow>({ minRaw: Number, score: Number }, { _id: false })], default: [] },
    sourceNote: { type: String, required: true },
    active: { type: Boolean, required: true },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { collection: "scoreScales", versionKey: false, strict: true },
);
scaleSchema.index({ exam: 1, section: 1, version: 1 }, { unique: true });
scaleSchema.index({ exam: 1, section: 1 }, { unique: true, partialFilterExpression: { active: true }, name: "one_active_scale" });

export const ScaleModel = defineModel<ScaleRecord>("ScoreScale", scaleSchema);

export type AttemptSection = {
  key: string;
  title: string;
  /** The exact question version ids served (variant already chosen). */
  questionIds: string[];
  variant: "standard" | "hard";
  startedAt: Date | null;
  /** MOCK-03: from the app clock; the browser's timer is display only. */
  deadlineAt: Date | null;
  lockedAt: Date | null;
  minutes: number;
};

export type AttemptAnswer = { questionId: string; value: AnswerValue; seq: number; firstSavedAt: Date; savedAt: Date };

export type SectionResult = {
  key: string;
  raw: number;
  max: number;
  /** Converted score (band etc.), null when no active table or still grading. */
  scaled: number | null;
  scaleVersion: number | null;
};

export type AttemptResult = {
  sections: SectionResult[];
  overall: number | null;
  bySkill: Record<string, { correct: number; total: number }>;
  byType: Record<string, { seconds: number; count: number }>;
};

/**
 * Listening: one recording in one attempt. It counts as played only once the browser
 * says it started. `plays` holds the ids of the recent presses of Play (at most
 * AUDIO_TRIES before it starts, and as many again to carry on after a refresh).
 */
export type AudioPlay = { stimulusId: string; plays: string[]; startedAt: Date | null; endedAt: Date | null; position: number };

export type ExamAttemptRecord = {
  _id: string;
  userId: string;
  formId: string;
  formKey: string;
  exam: ExamKey;
  mode: FormMode;
  /** Copied from the form at the start. */
  beta: boolean;
  status: AttemptStatus;
  currentSection: number;
  sections: AttemptSection[];
  answers: AttemptAnswer[];
  /** Non-null while open; unique per user and form, so a second open attempt can't be created. */
  openKey: string | null;
  freeKey: string | null;
  entitlementId: string | null;
  integrity: { type: IntegrityType; at: Date; detail: string }[];
  audio: AudioPlay[];
  /** MOCK-09: sessions that saved answers (more than one is flagged). */
  sessionIds: string[];
  result: AttemptResult | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const attemptSchema = new Schema<ExamAttemptRecord>(
  {
    _id: ID_FIELD,
    userId: { type: String, required: true },
    formId: { type: String, required: true },
    formKey: { type: String, required: true },
    exam: { type: String, required: true, enum: EXAM_LIST },
    mode: { type: String, required: true, enum: ["full", "practice"] },
    beta: { type: Boolean, default: false },
    status: { type: String, required: true, enum: ATTEMPT_STATUSES },
    currentSection: { type: Number, required: true, default: 0 },
    sections: {
      type: [
        new Schema<AttemptSection>(
          {
            key: String,
            title: String,
            questionIds: [String],
            variant: { type: String, enum: ["standard", "hard"] },
            startedAt: { type: Date, default: null },
            deadlineAt: { type: Date, default: null },
            lockedAt: { type: Date, default: null },
            minutes: Number,
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    answers: {
      type: [new Schema<AttemptAnswer>({ questionId: String, value: Schema.Types.Mixed, seq: Number, firstSavedAt: Date, savedAt: Date }, { _id: false })],
      default: [],
    },
    openKey: { type: String, default: null },
    freeKey: { type: String, default: null },
    entitlementId: { type: String, default: null },
    integrity: { type: [new Schema({ type: String, at: Date, detail: String }, { _id: false })], default: [] },
    audio: { type: [new Schema<AudioPlay>({ stimulusId: String, plays: [String], startedAt: { type: Date, default: null }, endedAt: { type: Date, default: null }, position: { type: Number, default: 0 } }, { _id: false })], default: [] },
    sessionIds: { type: [String], default: [] },
    result: { type: Schema.Types.Mixed, default: null },
    submittedAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "examAttempts", versionKey: false, strict: true },
);
attemptSchema.index({ openKey: 1 }, { unique: true, partialFilterExpression: { openKey: { $type: "string" } } });
// MOCK-08: one free attempt per person per free form, even with parallel starts.
attemptSchema.index({ freeKey: 1 }, { unique: true, partialFilterExpression: { freeKey: { $type: "string" } } });
attemptSchema.index({ userId: 1, _id: -1 });
attemptSchema.index({ status: 1, updatedAt: 1 });

export const ExamAttemptModel = defineModel<ExamAttemptRecord>("ExamAttempt", attemptSchema);

/** MOCK-07: one essay waiting for, or with, its AI (or human) grade. */
export type EssayGradeRecord = {
  _id: string;
  attemptId: string;
  questionId: string;
  userId: string;
  rubric: string;
  /** The title the student chose, when the test offers several. */
  title: string | null;
  text: string;
  words: number;
  status: "queued" | "graded" | "needs_review";
  tries: number;
  lockedUntil: Date | null;
  /** "limit": saved, and waiting because our AI limit was reached. */
  waiting: "limit" | null;
  criteria: { name: string; score: number; feedback: string }[];
  /** Final score for the essay on the rubric's scale (e.g. an IELTS band). */
  score: number | null;
  gradedBy: "ai" | "human" | null;
  reviewerId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const essayGradeSchema = new Schema<EssayGradeRecord>(
  {
    _id: ID_FIELD,
    attemptId: { type: String, required: true },
    questionId: { type: String, required: true },
    userId: { type: String, required: true },
    rubric: { type: String, required: true },
    title: { type: String, default: null },
    text: { type: String, default: "" },
    words: { type: Number, required: true },
    status: { type: String, required: true, enum: ["queued", "graded", "needs_review"] },
    tries: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
    waiting: { type: String, enum: ["limit", null], default: null },
    criteria: { type: [new Schema({ name: String, score: Number, feedback: String }, { _id: false })], default: [] },
    score: { type: Number, default: null },
    gradedBy: { type: String, enum: ["ai", "human", null], default: null },
    reviewerId: { type: String, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "essayGrades", versionKey: false, strict: true },
);
essayGradeSchema.index({ attemptId: 1, questionId: 1 }, { unique: true });
essayGradeSchema.index({ status: 1, createdAt: 1 });

export const EssayGradeModel = defineModel<EssayGradeRecord>("EssayGrade", essayGradeSchema);

/** MOCK-10: how often a person saw a question today in practice mode. _id = "<user>:<question key>:<day>". */
export type ExposureRecord = { _id: string; userId: string; count: number; expiresAt: Date };

const exposureSchema = new Schema<ExposureRecord>(
  { _id: { type: String, required: true }, userId: { type: String, required: true }, count: { type: Number, required: true }, expiresAt: { type: Date, required: true } },
  { collection: "practiceExposures", versionKey: false, strict: true },
);
exposureSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ExposureModel = defineModel<ExposureRecord>("PracticeExposure", exposureSchema);
