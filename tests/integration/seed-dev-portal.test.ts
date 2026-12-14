import { describe, expect, it } from "vitest";

import { bookingInArg, bookingStartAt, checkSeedTarget } from "../../scripts/seed-dev-portal.mjs";

describe("seed-dev-portal test-data command", () => {
  it("only runs on aa_dev without --allow-staging", () => {
    expect(() => checkSeedTarget("aa_dev", {}, false)).not.toThrow();
    expect(() => checkSeedTarget("aa_staging", {}, false)).toThrow(/aa_dev/);
    expect(() => checkSeedTarget("aa_dev", { APP_ENV: "staging" }, false)).toThrow(/--allow-staging/);
    expect(() => checkSeedTarget("test", {}, false)).toThrow(/aa_dev/);
  });

  it("with --allow-staging also runs on aa_staging", () => {
    expect(() => checkSeedTarget("aa_staging", { APP_ENV: "staging" }, true)).not.toThrow();
    expect(() => checkSeedTarget("aa_dev", {}, true)).not.toThrow();
    expect(() => checkSeedTarget("test", {}, true)).toThrow(/aa_staging/);
  });

  it("always refuses production, whatever the options", () => {
    for (const allowStaging of [false, true]) {
      expect(() => checkSeedTarget("aa_production", {}, allowStaging)).toThrow(/production/);
      expect(() => checkSeedTarget("aa_production", { APP_ENV: "staging" }, allowStaging)).toThrow(/production/);
      expect(() => checkSeedTarget("AA_PROD", {}, allowStaging)).toThrow(/production/);
      expect(() => checkSeedTarget("aa_staging", { APP_ENV: "production" }, allowStaging)).toThrow(/production/);
      expect(() => checkSeedTarget("aa_dev", { APP_ENV: " Production " }, allowStaging)).toThrow(/production/);
    }
  });

  it("reads --booking-in as whole minutes from 5 to 180", () => {
    expect(bookingInArg(["--student", "a@b.co"])).toBeNull();
    expect(bookingInArg(["--booking-in", "15"])).toBe(15);
    for (const bad of [["--booking-in"], ["--booking-in", "4"], ["--booking-in", "181"], ["--booking-in", "7.5"], ["--booking-in", "soon"]]) {
      expect(() => bookingInArg(bad)).toThrow(/--booking-in/);
    }
  });

  it("starts the booking that many minutes from now, rounded up to the minute", () => {
    const now = new Date("2026-12-14T12:00:30Z");
    expect(bookingStartAt(now, 15).toISOString()).toBe("2026-12-14T12:16:00.000Z");
  });

  it("without --booking-in keeps the old default: the next quarter hour about an hour away", () => {
    // 12:00 UTC is 17:00 in Pakistan, well before midnight.
    expect(bookingStartAt(new Date("2026-12-14T12:05:00Z"), null).toISOString()).toBe("2026-12-14T13:15:00.000Z");
  });
});
