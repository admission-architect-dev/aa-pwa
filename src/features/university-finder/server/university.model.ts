import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import { FEE_CURRENCIES, type FeeCurrency, LEVELS, type Level } from "../constants/university.constants";
import { SUBJECT_KEYS, type SubjectKey } from "../matching";

/**
 * SRD 4.6 step 1: Content Editors maintain universities and courses.
 * `internal` holds what students must never see (UNI-03): it's only read by the
 * staff serializer, and the student serializer is a whitelist.
 */
export type UniversityRecord = {
  _id: string;
  name: string;
  /** ISO 3166-1 alpha-2, from the configured list. */
  country: string;
  city: string;
  website: string | null;
  rankings: { source: string; year: number; rank: number }[];
  internal: { notes: string; pathwayProvider: string | null; commissionPercent: number | null; partner: boolean };
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
};

const universitySchema = new Schema<UniversityRecord>(
  {
    _id: ID_FIELD,
    name: { type: String, required: true },
    country: { type: String, required: true },
    city: { type: String, default: "" },
    website: { type: String, default: null },
    rankings: { type: [new Schema({ source: String, year: Number, rank: Number }, { _id: false })], default: [] },
    internal: {
      type: new Schema({ notes: { type: String, default: "" }, pathwayProvider: { type: String, default: null }, commissionPercent: { type: Number, default: null }, partner: { type: Boolean, default: false } }, { _id: false }),
      default: () => ({}),
    },
    active: { type: Boolean, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
    updatedBy: { type: String, required: true },
  },
  { collection: "universities", versionKey: false, strict: true },
);
universitySchema.index({ name: 1 });
universitySchema.index({ country: 1, name: 1 });

export const UniversityModel = defineModel<UniversityRecord>("University", universitySchema);

export type CourseRecord = {
  _id: string;
  universityId: string;
  /** Copied from the university so search needs one query; kept in step on save. */
  universityName: string;
  country: string;
  city: string;
  name: string;
  level: Level;
  subject: SubjectKey;
  durationMonths: number;
  /** Months (1–12) the course starts. */
  intakes: number[];
  /** UNI-02: every fee keeps its source and the day it was checked. */
  tuition: { amountMinor: number; currency: FeeCurrency; academicYear: string; sourceUrl: string; verifiedOn: Date };
  english: { ielts: number | null; note: string };
  academic: { minPercent: number | null; note: string };
  deadline: string | null;
  courseUrl: string;
  internalNotes: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  updatedBy: string;
};

const courseSchema = new Schema<CourseRecord>(
  {
    _id: ID_FIELD,
    universityId: { type: String, required: true },
    universityName: { type: String, required: true },
    country: { type: String, required: true },
    city: { type: String, default: "" },
    name: { type: String, required: true },
    level: { type: String, required: true, enum: LEVELS },
    subject: { type: String, required: true, enum: SUBJECT_KEYS },
    durationMonths: { type: Number, required: true },
    intakes: { type: [Number], default: [] },
    tuition: {
      type: new Schema(
        { amountMinor: { type: Number, required: true }, currency: { type: String, required: true, enum: FEE_CURRENCIES }, academicYear: { type: String, required: true }, sourceUrl: { type: String, required: true }, verifiedOn: { type: Date, required: true } },
        { _id: false },
      ),
      required: true,
    },
    english: { type: new Schema({ ielts: { type: Number, default: null }, note: { type: String, default: "" } }, { _id: false }), default: () => ({}) },
    academic: { type: new Schema({ minPercent: { type: Number, default: null }, note: { type: String, default: "" } }, { _id: false }), default: () => ({}) },
    deadline: { type: String, default: null },
    courseUrl: { type: String, required: true },
    internalNotes: { type: String, default: "" },
    active: { type: Boolean, required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
    updatedBy: { type: String, required: true },
  },
  { collection: "courses", versionKey: false, strict: true },
);
courseSchema.index({ active: 1, level: 1, country: 1, subject: 1 });
courseSchema.index({ universityId: 1 });
courseSchema.index({ "tuition.verifiedOn": 1 });

export const CourseModel = defineModel<CourseRecord>("Course", courseSchema);

/** UNI-04: a student's saved courses (max 50). */
export type FavouriteRecord = { _id: string; userId: string; courseId: string; createdAt: Date };

const favouriteSchema = new Schema<FavouriteRecord>(
  { _id: ID_FIELD, userId: { type: String, required: true }, courseId: { type: String, required: true }, createdAt: { type: Date, required: true } },
  { collection: "favourites", versionKey: false, strict: true },
);
favouriteSchema.index({ userId: 1, courseId: 1 }, { unique: true });

export const FavouriteModel = defineModel<FavouriteRecord>("Favourite", favouriteSchema);

/** UNI-04: the official shortlist a counsellor builds for one student (_id = studentId). */
export type ShortlistItem = { courseId: string; comment: string; addedBy: string; addedAt: Date };
export type ShortlistRecord = { _id: string; items: ShortlistItem[]; createdAt: Date; updatedAt: Date; updatedBy: string };

const shortlistSchema = new Schema<ShortlistRecord>(
  {
    _id: { type: String, required: true },
    items: { type: [new Schema({ courseId: String, comment: String, addedBy: String, addedAt: Date }, { _id: false })], default: [] },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
    updatedBy: { type: String, required: true },
  },
  { collection: "shortlists", versionKey: false, strict: true },
);

export const ShortlistModel = defineModel<ShortlistRecord>("Shortlist", shortlistSchema);
