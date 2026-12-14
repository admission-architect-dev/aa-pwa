import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";

import { LEVELS, type Level } from "../constants/university.constants";

/**
 * Bulk "show to students" (Admin → Universities): switches every course of a country (and
 * optionally a level) on or off, a batch at a time, so 27,000+ courses never time out.
 */
export type VisibilityJobRecord = {
  _id: string;
  country: string;
  level: Level | null;
  /** true = show to students, false = hide. */
  active: boolean;
  status: "running" | "done";
  /** Courses to change when the job started (the preview count). */
  total: number;
  /** Courses changed so far, and universities switched on so their courses can show. */
  done: number;
  universitiesSwitchedOn: number;
  /** Last course _id handled: batches walk the courses in _id order. */
  lastId: string | null;
  createdBy: string;
  createdAt: Date;
  lastProgressAt: Date;
  finishedAt: Date | null;
  /** Set while a step runs; a lock older than a few minutes is taken over. */
  stepLockAt: Date | null;
  /** "visibility" while running: the unique index lets one bulk change run at a time. */
  runLock: string | null;
};

const jobSchema = new Schema<VisibilityJobRecord>(
  {
    _id: ID_FIELD,
    country: { type: String, required: true },
    level: { type: String, enum: [...LEVELS, null], default: null },
    active: { type: Boolean, required: true },
    status: { type: String, required: true, enum: ["running", "done"] },
    total: { type: Number, required: true },
    done: { type: Number, default: 0 },
    universitiesSwitchedOn: { type: Number, default: 0 },
    lastId: { type: String, default: null },
    createdBy: { type: String, required: true },
    createdAt: { type: Date, required: true },
    lastProgressAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    stepLockAt: { type: Date, default: null },
    runLock: { type: String, default: null },
  },
  { collection: "catalogue_visibility_jobs", versionKey: false, strict: true },
);
jobSchema.index({ runLock: 1 }, { unique: true, partialFilterExpression: { runLock: { $type: "string" } } });
jobSchema.index({ createdAt: -1 });

export const VisibilityJobModel = defineModel<VisibilityJobRecord>("CatalogueVisibilityJob", jobSchema);
