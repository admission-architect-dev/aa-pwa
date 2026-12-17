import "server-only";

import { z } from "zod";

import { auditExportJobDefinition } from "@/features/admin/server/reports";
import { applicationsJobDefinition } from "@/features/applications/server/applications";
import { bookingsJobDefinition } from "@/features/bookings/server/booking-jobs";
import { internshipsJobDefinition } from "@/features/internships/server/internship-jobs";
import { leadSlaJobDefinition } from "@/features/leads/server/lead-sla";
import { mockEngineJobDefinition } from "@/features/mock-engine/server/engine-jobs";
import { sampleCleanupJobDefinition } from "@/features/mock-tests/server/sample-cleanup";
import { notificationJobDefinition } from "@/features/notifications/server/notify";
import { paymentsJobDefinition } from "@/features/payments/server/payment-jobs";
import { privacyJobDefinition } from "@/features/profiles/server/privacy";
import { speakingJobDefinition } from "@/features/speaking-ai/server/speaking";
import { supportJobDefinition } from "@/features/support/server/support";
import type { GuardContext, GuardDefinition } from "@/lib/access/guard";
import { AppError } from "@/lib/errors/app-error";
import { guardJobDefinition } from "@/lib/guard/guard-jobs";
import { withJobLock } from "@/lib/guard/job-lock";
import { MINUTE_MS } from "@/lib/time/clock";

/**
 * R144: the scheduler calls one endpoint every 15 minutes instead of 13
 * endpoints on their own timers (~2,350 calls a day). Each call starts the app
 * and opens the database, which used up Vercel's free CPU allowance even with
 * no visitors. Now ~96 calls a day; jobs that used to run every 2 or 5 minutes
 * run every 15, which the owner accepted on 17 Dec 2026.
 */
export const TICK_MINUTES = 15;

const DAY_MINUTES = 24 * 60;

type Timing = { every: number; offset?: number } | { daily: { hour: number; minute: number } };

/** A job's definition seen from outside: any input schema, any result. */
type AnyJobDefinition = Pick<GuardDefinition<z.ZodType, unknown>, "name" | "input"> & {
  handler: (input: never, ctx: GuardContext) => Promise<unknown>;
};

export type ScheduledJob = { definition: AnyJobDefinition; timing: Timing };

/**
 * Every timed job (docs/SCHEDULED_JOBS.md). Minutes are UTC. Hourly jobs are
 * spread over the four quarter-hour calls; the daily ones run at 08:30 in Pakistan.
 */
export const SCHEDULED_JOBS: readonly ScheduledJob[] = [
  { definition: mockEngineJobDefinition, timing: { every: TICK_MINUTES } },
  { definition: speakingJobDefinition, timing: { every: TICK_MINUTES } },
  { definition: notificationJobDefinition, timing: { every: TICK_MINUTES } },
  { definition: bookingsJobDefinition, timing: { every: TICK_MINUTES } },
  { definition: leadSlaJobDefinition, timing: { every: TICK_MINUTES } },
  { definition: paymentsJobDefinition, timing: { every: TICK_MINUTES } },
  { definition: privacyJobDefinition, timing: { every: 60, offset: 0 } },
  { definition: guardJobDefinition, timing: { every: 60, offset: 0 } },
  { definition: applicationsJobDefinition, timing: { every: 60, offset: 15 } },
  { definition: internshipsJobDefinition, timing: { every: 60, offset: 30 } },
  { definition: supportJobDefinition, timing: { every: 60, offset: 45 } },
  { definition: auditExportJobDefinition, timing: { daily: { hour: 3, minute: 20 } } },
  { definition: sampleCleanupJobDefinition, timing: { daily: { hour: 3, minute: 25 } } },
];

/**
 * The jobs due on the call at `now`. A call covers the 15 minutes that end at
 * the last quarter hour, so a call that arrives a few minutes late still runs
 * the same jobs, and each job runs once per period. If a call is missed, the
 * jobs catch up on their next run (every job is safe to repeat).
 */
export function dueOnTick(now: Date, jobs: readonly ScheduledJob[] = SCHEDULED_JOBS): ScheduledJob[] {
  const end = Math.floor(now.getTime() / MINUTE_MS / TICK_MINUTES) * TICK_MINUTES;
  const start = end - TICK_MINUTES;
  // True when a moment `offset + k·period` (minutes since 1970, UTC) falls in (start, end].
  const crosses = (period: number, offset: number) => Math.floor((end - offset) / period) > Math.floor((start - offset) / period);
  return jobs.filter(({ timing }) =>
    "daily" in timing ? crosses(DAY_MINUTES, timing.daily.hour * 60 + timing.daily.minute) : crosses(timing.every, timing.offset ?? 0),
  );
}

export type TickJobResult = { job: string; result: "ok" | "busy" | "failed" };
export type TickResult = { jobs: TickJobResult[] };

/**
 * Runs the due jobs side by side. Each keeps its own lock and time limit
 * (GUARD-10), so a job still running from the last call answers "busy" and is
 * skipped, and one failing job doesn't stop the others. Failures are logged
 * by job name and error code only.
 */
export async function runDueJobs(jobs: readonly ScheduledJob[], ctx: GuardContext): Promise<TickResult> {
  const now = ctx.deps.clock.now();
  const settled = await Promise.allSettled(
    jobs.map(({ definition }) => withJobLock(definition.name, now, () => definition.handler(definition.input.parse({}) as never, ctx))),
  );
  return {
    jobs: settled.map((outcome, index): TickJobResult => {
      const job = jobs[index]!.definition.name;
      if (outcome.status === "fulfilled") return { job, result: "ok" };
      const error: unknown = outcome.reason;
      if (error instanceof AppError && error.code === "INVALID_STATE") return { job, result: "busy" };
      console.error(JSON.stringify({ level: "error", event: "jobs.tick_failed", job, reason: error instanceof AppError ? error.code : "unexpected" }));
      return { job, result: "failed" };
    }),
  };
}

const noInput = z.object({});

/** POST /api/v1/jobs/tick, every 15 minutes, with the job secret. */
export const tickJobDefinition = {
  name: "jobs.tick",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => runDueJobs(dueOnTick(ctx.deps.clock.now()), ctx),
} satisfies GuardDefinition<typeof noInput, TickResult>;
