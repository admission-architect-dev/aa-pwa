import "server-only";

import { z } from "zod";

import type { GuardDefinition } from "@/lib/access/guard";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS } from "@/lib/time/clock";

import type { EnrolmentStatus } from "../constants";
import { todayIn } from "./access";
import { progressFor, tellAtRisk } from "./delivery";
import { expireOffers } from "./intern-applications";
import { type EnrolmentRecord, EnrolmentModel, type ProgrammeRecord, ProgrammeModel } from "./internship.model";
import { closeFinishedSessions } from "@/features/lab/server/lab";

import { deleteExpiredMessages } from "./messages";

type Deps = Pick<ServerDeps, "env" | "clock" | "email">;

/**
 * Hourly: expire unanswered offers, start programmes on their start date,
 * flag at-risk interns (VINT-09, at most one alert a week per intern) and
 * delete messages past retention. Safe to run twice.
 */
export async function runInternshipsJob(deps: Deps): Promise<{ expired: number; started: number; atRisk: number; messagesDeleted: number }> {
  const now = deps.clock.now();
  const expired = await expireOffers(now);
  const started = (
    await ProgrammeModel.updateMany(
      { status: "published", startDate: op({ $lte: todayIn(now) }) },
      { $set: { status: "in_progress", updatedAt: now }, $push: { history: { status: "in_progress", at: now, by: "system" } } },
    )
  ).modifiedCount;

  let atRisk = 0;
  const running = await ProgrammeModel.find({ status: "in_progress" }).lean<ProgrammeRecord[]>();
  const managers = running.length ? (await UserModel.find({ role: op({ $in: ["admin", "super_admin"] as Role[] }), status: "active" }, { _id: 1 }).lean()).map((user) => user._id) : [];
  for (const programme of running) {
    const enrolments = await EnrolmentModel.find({ programmeId: programme._id, status: op({ $in: ["enrolled", "active"] as EnrolmentStatus[] }) }).lean<EnrolmentRecord[]>();
    for (const enrolment of enrolments) {
      const progress = await progressFor(enrolment, now, programme);
      if (!progress.atRisk) {
        if (enrolment.atRisk) await EnrolmentModel.updateOne({ _id: enrolment._id }, { $set: { atRisk: false } });
        continue;
      }
      // Claim the alert first so two overlapping runs can't both send it.
      const claimed = await EnrolmentModel.findOneAndUpdate(
        { _id: enrolment._id, $or: [{ atRiskAlertedAt: null }, { atRiskAlertedAt: op({ $lte: new Date(now.getTime() - 7 * DAY_MS) }) }] },
        { $set: { atRisk: true, atRiskAlertedAt: now } },
        { returnDocument: "after" },
      ).lean<EnrolmentRecord>();
      if (!claimed) continue;
      await tellAtRisk(claimed, programme, progress, managers, deps);
      atRisk += 1;
    }
  }
  const messagesDeleted = await deleteExpiredMessages(now);
  // LAB-06/07: live sessions left open close on their own and record attendance.
  await closeFinishedSessions(now);
  return { expired, started, atRisk, messagesDeleted };
}

const noInput = z.object({});

/** POST /api/v1/jobs/internships, hourly, with the job secret. */
export const internshipsJobDefinition = {
  name: "jobs.internships",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => runInternshipsJob(ctx.deps),
} satisfies GuardDefinition<typeof noInput, { expired: number; started: number; atRisk: number; messagesDeleted: number }>;
