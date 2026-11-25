import { describe, expect, it } from "vitest";

import { dueJobs } from "../../ops/scheduler/worker.js";

const at = (iso: string) => dueJobs(new Date(iso)) as string[];

describe("job scheduler", () => {
  it("runs each job on its interval", () => {
    expect(at("2026-12-01T10:00:00Z")).toEqual(["mock-engine", "speaking", "notifications", "bookings", "lead-sla"]);
    expect(at("2026-12-01T10:01:00Z")).toEqual(["payments"]);
    expect(at("2026-12-01T10:07:00Z")).toEqual(["privacy"]);
    expect(at("2026-12-01T10:17:00Z")).toEqual(["guard"]);
    expect(at("2026-12-01T03:20:00Z")).toEqual(["mock-engine", "speaking", "notifications", "bookings", "audit-export"]);
  });

  it("over a day, each job runs the expected number of times", () => {
    const counts = new Map<string, number>();
    for (let minute = 0; minute < 24 * 60; minute += 1) {
      for (const job of at(new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString())) counts.set(job, (counts.get(job) ?? 0) + 1);
    }
    expect(Object.fromEntries(counts)).toEqual({
      "mock-engine": 720,
      speaking: 720,
      notifications: 288,
      bookings: 288,
      "lead-sla": 96,
      payments: 96,
      privacy: 24,
      applications: 24,
      internships: 24,
      support: 24,
      guard: 24,
      "audit-export": 1,
      "mock-sample-cleanup": 1,
    });
  });
});
