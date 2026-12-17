import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import {
  BUDGET_CURRENCIES,
  CURRENT_LEVELS,
  EXAM_KEYS,
  type Exam,
  GRADING_SYSTEMS,
  INTAKE_TERMS,
  LANGUAGES,
  SCORE_SOURCES,
  type ScoreSource,
  TARGET_LEVELS,
} from "../constants/profile.constants";
import {
  type FinderQuizRecord,
  QUIZ_BUDGET_BANDS,
  QUIZ_ENGLISH_TESTS,
  QUIZ_INTERESTS,
  QUIZ_PRIORITIES,
  QUIZ_QUALIFICATIONS,
  QUIZ_SCHOLARSHIP_NEEDS,
  QUIZ_STARTS,
} from "../constants/finder-quiz.constants";

/**
 * PROF-01/02: everything about a person beyond the account itself (name, email,
 * date of birth and country live on the user record). One per user; _id = userId.
 */
export type ProfileRecord = {
  _id: string;
  phone: string | null;
  city: string | null;
  timeZone: string | null;
  language: keyof typeof LANGUAGES;
  photoFileId: string | null;
  academic: {
    currentLevel: keyof typeof CURRENT_LEVELS | null;
    institution: string | null;
    grade: { system: keyof typeof GRADING_SYSTEMS; score: number } | null;
    targetLevel: keyof typeof TARGET_LEVELS | null;
    targetCountries: string[];
    majors: string[];
    intake: { term: keyof typeof INTAKE_TERMS; year: number } | null;
    /** Money in minor units (paisa, cents, pence). */
    budget: { currency: (typeof BUDGET_CURRENCIES)[number]; minMinor: number; maxMinor: number } | null;
  };
  /** University Finder "Find my right fit" answers. Absent on profiles saved before the quiz. */
  finderQuiz?: FinderQuizRecord | null;
  createdAt: Date;
  updatedAt: Date;
};

const profileSchema = new Schema<ProfileRecord>(
  {
    _id: { type: String, required: true },
    phone: { type: String, default: null },
    city: { type: String, default: null },
    timeZone: { type: String, default: null },
    language: { type: String, enum: Object.keys(LANGUAGES), default: "en" },
    photoFileId: { type: String, default: null },
    academic: {
      type: new Schema(
        {
          currentLevel: { type: String, enum: [...Object.keys(CURRENT_LEVELS), null], default: null },
          institution: { type: String, default: null },
          grade: { type: new Schema({ system: { type: String, enum: Object.keys(GRADING_SYSTEMS) }, score: Number }, { _id: false }), default: null },
          targetLevel: { type: String, enum: [...Object.keys(TARGET_LEVELS), null], default: null },
          targetCountries: { type: [String], default: [] },
          majors: { type: [String], default: [] },
          intake: { type: new Schema({ term: { type: String, enum: Object.keys(INTAKE_TERMS) }, year: Number }, { _id: false }), default: null },
          budget: {
            type: new Schema({ currency: { type: String, enum: BUDGET_CURRENCIES }, minMinor: Number, maxMinor: Number }, { _id: false }),
            default: null,
          },
        },
        { _id: false },
      ),
      default: () => ({ targetCountries: [], majors: [] }),
    },
    finderQuiz: {
      type: new Schema<FinderQuizRecord>(
        {
          qualification: { type: String, enum: [...Object.keys(QUIZ_QUALIFICATIONS), null], default: null },
          result: { type: String, default: null },
          interests: { type: [String], enum: Object.keys(QUIZ_INTERESTS), default: [] },
          budgetBand: { type: String, enum: [...Object.keys(QUIZ_BUDGET_BANDS), null], default: null },
          scholarshipNeed: { type: String, enum: [...Object.keys(QUIZ_SCHOLARSHIP_NEEDS), null], default: null },
          englishTest: { type: String, enum: [...Object.keys(QUIZ_ENGLISH_TESTS), null], default: null },
          anyCountry: { type: Boolean, default: false },
          countries: { type: [String], default: [] },
          priorities: { type: [String], enum: Object.keys(QUIZ_PRIORITIES), default: [] },
          preferredStart: { type: String, enum: [...Object.keys(QUIZ_STARTS), null], default: null },
          completedAt: { type: Date, default: null },
          updatedAt: { type: Date, required: true },
        },
        { _id: false },
      ),
      default: undefined,
    },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "profiles", versionKey: false, strict: true },
);

export const ProfileModel = defineModel<ProfileRecord>("Profile", profileSchema);

/** PROF-02/03: one score. `source` says how much to trust it. */
export type TestScoreRecord = {
  _id: string;
  userId: string;
  exam: Exam;
  component: string;
  score: number;
  takenOn: string | null;
  source: ScoreSource;
  verifiedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const testScoreSchema = new Schema<TestScoreRecord>(
  {
    _id: ID_FIELD,
    userId: { type: String, required: true },
    exam: { type: String, required: true, enum: EXAM_KEYS },
    component: { type: String, required: true },
    score: { type: Number, required: true },
    takenOn: { type: String, default: null },
    source: { type: String, required: true, enum: SCORE_SOURCES },
    verifiedBy: { type: String, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "testScores", versionKey: false, strict: true },
);
testScoreSchema.index({ userId: 1, exam: 1, component: 1 });

export const TestScoreModel = defineModel<TestScoreRecord>("TestScore", testScoreSchema);
