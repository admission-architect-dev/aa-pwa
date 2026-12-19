import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import type { SessionUser } from "@/lib/auth/session";
import { newId } from "@/lib/db/base-schema";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import { HOUR_MS } from "@/lib/time/clock";

import { catalogueImportTuning } from "./catalogue-import";
import { VisibilityJobModel, type VisibilityJobRecord } from "./catalogue-visibility.model";
import { countVisibility, switchNextBatch, type VisibilityPreview, type VisibilitySelection, visibilitySelection } from "./catalogue-visibility-batch";
import { CourseModel } from "./university.model";

/**
 * Admin → Universities → Show to students: switch every course of a country (and optionally a
 * level) on or off for students. Preview count first, then confirm; the change runs in batches
 * of a thousand courses, a few seconds a call, like the catalogue import. Admin and Super Admin
 * only ("catalogue:import"), audit-logged at the start and the end.
 */

/** A step lock this old belongs to a request that died. */
const STALE_STEP_MS = 2 * 60 * 1000;
/** A job that made no progress for this long no longer blocks other bulk changes. */
const STALE_RUN_MS = 30 * 60 * 1000;
export const VISIBILITY_LOCK = "visibility";

function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

export const previewVisibilityDefinition = {
  name: "universities.visibility-preview",
  access: { kind: "permission", permission: "catalogue:import" },
  input: visibilitySelection,
  rateLimit: { limit: 300, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    signedIn(ctx.user);
    return countVisibility(input);
  },
} satisfies GuardDefinition<typeof visibilitySelection, VisibilityPreview>;

export type VisibilityProgress = { jobId: string; status: VisibilityJobRecord["status"]; total: number; done: number; universitiesSwitchedOn: number; busy: boolean };

function progressOf(job: VisibilityJobRecord, busy = false): VisibilityProgress {
  return { jobId: job._id, status: job.status, total: job.total, done: job.done, universitiesSwitchedOn: job.universitiesSwitchedOn, busy };
}

const isDuplicateKey = (error: unknown) => error instanceof Error && "code" in error && error.code === 11000;
const BUSY_MESSAGE = "Another bulk change is running. Try again when it has finished.";

/** Starts the change (after the preview): one bulk change at a time, a stuck one is taken over after half an hour. */
export const startVisibilityDefinition = {
  name: "universities.visibility-start",
  access: { kind: "permission", permission: "catalogue:import" },
  input: visibilitySelection,
  rateLimit: { limit: 60, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const now = ctx.deps.clock.now();
    const counts = await countVisibility(input);
    const job: VisibilityJobRecord = {
      _id: newId(),
      country: input.country,
      level: input.level,
      active: input.active,
      status: "running",
      total: counts.courses,
      done: 0,
      universitiesSwitchedOn: 0,
      lastId: null,
      createdBy: user.id,
      createdAt: now,
      lastProgressAt: now,
      finishedAt: null,
      stepLockAt: null,
      runLock: VISIBILITY_LOCK,
    };
    try {
      await VisibilityJobModel.create([job]);
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const holder = await VisibilityJobModel.findOne({ runLock: VISIBILITY_LOCK }).lean<VisibilityJobRecord>();
      if (holder && holder.lastProgressAt.getTime() >= now.getTime() - STALE_RUN_MS) throw new AppError("INVALID_STATE", BUSY_MESSAGE);
      if (holder) await VisibilityJobModel.updateOne({ _id: holder._id, runLock: VISIBILITY_LOCK }, { $set: { status: "done", runLock: null, finishedAt: now } });
      try {
        await VisibilityJobModel.create([job]);
      } catch (retry) {
        if (isDuplicateKey(retry)) throw new AppError("INVALID_STATE", BUSY_MESSAGE);
        throw retry;
      }
    }
    await recordAudit({ actor: actorOf(user), action: "universities.visibility_started", targetType: "catalogue_visibility", targetId: job._id, meta: ctx.meta, after: counts });
    return progressOf(job);
  },
} satisfies GuardDefinition<typeof visibilitySelection, VisibilityProgress>;

const jobInput = z.object({ jobId: z.uuid() });

/** Call until it reports "done": each call changes batches of a thousand courses for a few seconds. */
export const stepVisibilityDefinition = {
  name: "universities.visibility-step",
  access: { kind: "permission", permission: "catalogue:import" },
  input: jobInput,
  rateLimit: { limit: 1_000, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const clock = ctx.deps.clock;
    // Only the person who started the change carries it on.
    const job = await VisibilityJobModel.findOne({ _id: input.jobId, createdBy: user.id }).lean<VisibilityJobRecord>();
    if (!job) throw new AppError("NOT_FOUND", "Bulk change not found.");
    if (job.status === "done") return progressOf(job);
    const lockedAt = clock.now();
    const free = { $or: [{ stepLockAt: null }, { stepLockAt: op({ $lt: new Date(lockedAt.getTime() - STALE_STEP_MS) }) }] };
    if ((await VisibilityJobModel.updateOne({ _id: job._id, status: "running", ...free }, { $set: { stepLockAt: lockedAt } })).modifiedCount !== 1) return progressOf(job, true);

    const selection: VisibilitySelection = { country: job.country, level: job.level, active: job.active };
    let { lastId, done, universitiesSwitchedOn } = job;
    let finished = false;
    const started = performance.now();
    try {
      // At least one batch per call, then more while the call has time left.
      for (let first = true; first || performance.now() - started < catalogueImportTuning.stepBudgetMs; first = false) {
        const batch = await switchNextBatch(selection, lastId, user.id, () => clock.now());
        if (!batch) {
          finished = true;
          break;
        }
        ({ lastId } = batch);
        done += batch.courses;
        universitiesSwitchedOn += batch.universities;
        await VisibilityJobModel.updateOne({ _id: job._id }, { $set: { lastId, done, universitiesSwitchedOn, lastProgressAt: clock.now() } });
      }
      if (finished) {
        const closed = await VisibilityJobModel.updateOne({ _id: job._id, status: "running" }, { $set: { status: "done", runLock: null, finishedAt: clock.now() } });
        if (closed.modifiedCount === 1) {
          await recordAudit({
            actor: actorOf(user),
            action: "universities.visibility_changed",
            targetType: "catalogue_visibility",
            targetId: job._id,
            meta: ctx.meta,
            after: { country: job.country, level: job.level, active: job.active, courses: done, universitiesSwitchedOn },
          });
        }
      }
    } finally {
      await VisibilityJobModel.updateOne({ _id: job._id, stepLockAt: lockedAt }, { $set: { stepLockAt: null } });
    }
    const latest = await VisibilityJobModel.findById(job._id).lean<VisibilityJobRecord>();
    if (!latest) throw new AppError("NOT_FOUND", "Bulk change not found.");
    return progressOf(latest);
  },
} satisfies GuardDefinition<typeof jobInput, VisibilityProgress>;

/** Countries that have courses, for the form (staff view). */
export async function countriesWithCourses(): Promise<string[]> {
  return ((await CourseModel.distinct("country")) as string[]).sort();
}
