import { describe, expect, it } from "vitest";

import { dueJobs } from "../../ops/scheduler/worker.js";

const at = (iso: string) => dueJobs(new Date(iso)) as string[];

describe("job scheduler (R144: one call every 15 minutes)", () => {
  it("calls only the tick endpoint, at each quarter hour", () => {
    expect(at("2026-12-01T10:00:00Z")).toEqual(["tick"]);
    expect(at("2026-12-01T10:15:00Z")).toEqual(["tick"]);
    expect(at("2026-12-01T10:01:00Z")).toEqual([]);
    expect(at("2026-12-01T10:14:00Z")).toEqual([]);
  });

  it("over a day, calls the app 96 times", () => {
    let calls = 0;
    for (let minute = 0; minute < 24 * 60; minute += 1) calls += at(new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString()).length;
    expect(calls).toBe(96);
  });
});
