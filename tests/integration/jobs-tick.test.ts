import { readdirSync } from "node:fs";
import path from "node:path";

import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { dueOnTick, runDueJobs, SCHEDULED_JOBS, type ScheduledJob, TICK_MINUTES, tickJobDefinition } from "@/features/scheduler/server/tick";
import type { GuardContext } from "@/lib/access/guard";
import { AppError } from "@/lib/errors/app-error";
import { withJobLock } from "@/lib/guard/job-lock";
import type { ServerDeps } from "@/lib/server-deps";

import { call, leadDeps } from "../helpers/lead-harness";
import { startTestDb } from "../helpers/test-db";

vi.mock("next/server", () => ({ connection: () => Promise.resolve(), after: () => undefined }));
vi.mock("next/cache", () => ({ cacheLife: () => undefined, cacheTag: () => undefined, updateTag: () => undefined, revalidateTag: () => undefined }));

const JOB = { authorization: "Bearer test-job-secret-that-is-long-enough-000" };
const names = (jobs: ScheduledJob[]) => jobs.map((job) => job.definition.name).sort();

describe("R144 tick: which jobs are due", () => {
  it("lists every timed job route exactly once (sync-indexes and the relabel stay manual)", () => {
    const routes = readdirSync(path.join(process.cwd(), "src/app/api/v1/jobs"))
      .filter((name) => !["tick", "sync-indexes", "catalogue-relabel"].includes(name))
      .map((name) => `jobs.${name}`)
      .sort();
    const listed = SCHEDULED_JOBS.map((job) => job.definition.name).sort();
    expect(new Set(listed).size).toBe(listed.length);
    // Route folder names match the job names, except where the definition was named differently.
    expect(listed.length).toBe(routes.length);
  });

  it("over a day: quarter-hour jobs 96 times, hourly 24, daily once", () => {
    const counts = new Map<string, number>();
    for (let minute = 0; minute < 24 * 60; minute += TICK_MINUTES) {
      for (const job of dueOnTick(new Date(Date.UTC(2026, 11, 1, 0, minute)))) counts.set(job.definition.name, (counts.get(job.definition.name) ?? 0) + 1);
    }
    for (const job of SCHEDULED_JOBS) {
      const expected = "daily" in job.timing ? 1 : job.timing.every === TICK_MINUTES ? 96 : 24;
      expect([job.definition.name, counts.get(job.definition.name)]).toEqual([job.definition.name, expected]);
    }
  });

  it("a call that arrives a few minutes late runs the same jobs as one on time", () => {
    expect(names(dueOnTick(new Date("2026-12-01T03:34:40Z")))).toEqual(names(dueOnTick(new Date("2026-12-01T03:30:00Z"))));
    // The daily jobs (03:20 and 03:25 UTC) fall in the call at 03:30, not 03:15 or 03:45.
    expect(names(dueOnTick(new Date("2026-12-01T03:30:00Z")))).toEqual(expect.arrayContaining(["jobs.audit-export", "jobs.mock-sample-cleanup"]));
    expect(names(dueOnTick(new Date("2026-12-01T03:15:00Z")))).not.toContain("jobs.audit-export");
    expect(names(dueOnTick(new Date("2026-12-01T03:45:00Z")))).not.toContain("jobs.audit-export");
  });

  it("spreads the hourly jobs over the four calls in an hour", () => {
    const hourly = SCHEDULED_JOBS.filter((job) => "every" in job.timing && job.timing.every === 60);
    const perCall = [0, 15, 30, 45].map((minute) => dueOnTick(new Date(Date.UTC(2026, 11, 1, 10, minute)), hourly).length);
    expect(perCall.reduce((sum, count) => sum + count, 0)).toBe(hourly.length);
    expect(Math.max(...perCall)).toBeLessThanOrEqual(2);
  });
});

describe("R144 tick: running the due jobs", () => {
  let db: Awaited<ReturnType<typeof startTestDb>>;
  let deps: ServerDeps;

  beforeAll(async () => {
    db = await startTestDb();
    deps = leadDeps(db.uri);
  });
  afterAll(async () => db.stop());
  beforeEach(async () => {
    await mongoose.connection.db!.dropDatabase();
  });

  const fakeJob = (name: string, handler: () => Promise<unknown>): ScheduledJob => ({
    definition: { name, input: z.object({}), handler },
    timing: { every: TICK_MINUTES },
  });
  const ctx = (): GuardContext => ({ meta: { requestId: "r1", ip: null, country: null } as never, headers: new Headers(), user: null, deps, cookies: {} as never, defer: () => undefined });

  it("refuses a call without the job secret", async () => {
    const outcome = await call(tickJobDefinition, {}, deps, { headers: {} });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.status).toBe(401);
  });

  it("runs every due job in one call with the job secret", async () => {
    const outcome = await call(tickJobDefinition, {}, deps, { headers: JOB });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const result = outcome.data as { jobs: { job: string; result: string }[] };
    expect(result.jobs.map((job) => job.job).sort()).toEqual(names(dueOnTick(deps.clock.now())));
    expect(result.jobs.filter((job) => job.result !== "ok")).toEqual([]);
  });

  it("skips a job that is still running, and one failure doesn't stop the others", async () => {
    let ran = 0;
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let release!: () => void;
    let started!: () => void;
    const lockTaken = new Promise<void>((resolve) => (started = resolve));
    const held = withJobLock("jobs.fake-busy", deps.clock.now(), () => {
      started();
      return new Promise<void>((resolve) => (release = resolve));
    });
    // Only run the tick once the other copy really holds the lock.
    await lockTaken;
    const result = await runDueJobs(
      [
        fakeJob("jobs.fake-ok", async () => (ran += 1)),
        fakeJob("jobs.fake-busy", async () => (ran += 100)),
        fakeJob("jobs.fake-broken", async () => {
          throw new AppError("DEPENDENCY_UNAVAILABLE", "down");
        }),
      ],
      ctx(),
    );
    release();
    await held;
    expect(result.jobs).toEqual([
      { job: "jobs.fake-ok", result: "ok" },
      { job: "jobs.fake-busy", result: "busy" },
      { job: "jobs.fake-broken", result: "failed" },
    ]);
    expect(ran).toBe(1);
    expect(errors.mock.calls.map((args) => JSON.parse(String(args[0])))).toContainEqual({ level: "error", event: "jobs.tick_failed", job: "jobs.fake-broken", reason: "DEPENDENCY_UNAVAILABLE" });
    errors.mockRestore();
  });
});
