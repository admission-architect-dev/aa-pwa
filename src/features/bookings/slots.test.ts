import { describe, expect, it } from "vitest";

import { localToUtc, offsetMinutes, toLocalParts } from "@/lib/time/zoned";

import { cellsFor, generateSlots, type SlotRules } from "./slots";

const hour: SlotRules = { durationMinutes: 60, bufferBeforeMinutes: 0, bufferAfterMinutes: 15, minNoticeHours: 12, maxAdvanceDays: 60 };

describe("zoned time", () => {
  it("converts wall-clock times both ways, including the UK changes", () => {
    expect(localToUtc("2026-12-01", "10:00", "Asia/Karachi")?.toISOString()).toBe("2026-12-01T05:00:00.000Z");
    expect(localToUtc("2026-03-28", "09:00", "Europe/London")?.toISOString()).toBe("2026-03-28T09:00:00.000Z");
    expect(localToUtc("2026-03-30", "09:00", "Europe/London")?.toISOString()).toBe("2026-03-30T08:00:00.000Z");
    // 01:30 on 29 March 2026 doesn't exist in London (clocks jump 01:00 → 02:00).
    expect(localToUtc("2026-03-29", "01:30", "Europe/London")).toBeNull();
    // 01:30 on 25 October 2026 happens twice; the earlier (BST) one is used.
    expect(localToUtc("2026-10-25", "01:30", "Europe/London")?.toISOString()).toBe("2026-10-25T00:30:00.000Z");
    expect(offsetMinutes(new Date("2026-07-01T12:00:00Z"), "Europe/London")).toBe(60);
    expect(toLocalParts(new Date("2026-07-01T23:30:00Z"), "Asia/Karachi")).toMatchObject({ date: "2026-07-02", time: "04:30", weekday: 4 });
  });
});

describe("BOOK-01 slot generation", () => {
  const london = { rules: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "09:00", end: "12:00" })), timeZone: "Europe/London", timeOff: [], busy: [] };

  it("acceptance: across the UK spring DST change, slots stay at 09:00 local time", () => {
    const slots = generateSlots({ ...london, type: hour, from: new Date("2026-03-27T00:00:00Z"), to: new Date("2026-04-01T00:00:00Z"), now: new Date("2026-03-20T00:00:00Z") });
    const firstPerDay = new Map<string, string>();
    for (const slot of slots) {
      const local = toLocalParts(slot.start, "Europe/London");
      if (!firstPerDay.has(local.date)) firstPerDay.set(local.date, local.time);
    }
    expect([...firstPerDay.values()].every((time) => time === "09:00")).toBe(true);
    expect(slots.find((slot) => toLocalParts(slot.start, "Europe/London").date === "2026-03-28")?.start.toISOString()).toBe("2026-03-28T09:00:00.000Z");
    expect(slots.find((slot) => toLocalParts(slot.start, "Europe/London").date === "2026-03-30")?.start.toISOString()).toBe("2026-03-30T08:00:00.000Z");
    // 60-minute sessions in a 09:00–12:00 window, every 15 minutes: 09:00 … 11:00 = 9 per day.
    expect(slots.filter((slot) => toLocalParts(slot.start, "Europe/London").date === "2026-03-29")).toHaveLength(9);
  });

  it("acceptance: nothing inside another booking's buffer, inside the notice period or after the advance window", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    const busy = [{ start: new Date("2026-12-02T09:00:00Z"), end: new Date("2026-12-02T10:15:00Z") }];
    const withBuffer: SlotRules = { ...hour, bufferBeforeMinutes: 15 };
    const slots = generateSlots({ ...london, busy, type: withBuffer, from: now, to: new Date("2027-06-01T00:00:00Z"), now });
    const onTheSecond = slots.filter((slot) => slot.start.toISOString().startsWith("2026-12-02")).map((slot) => slot.start.toISOString().slice(11, 16));
    // 10:15 would need a 10:00 buffer start, which overlaps the busy block.
    expect(onTheSecond).toEqual(["10:30", "10:45", "11:00"]);
    expect(slots.every((slot) => slot.start.getTime() >= now.getTime() + 12 * 3_600_000)).toBe(true);
    expect(slots.every((slot) => slot.start.getTime() <= now.getTime() + 60 * 86_400_000)).toBe(true);
    expect(slots.some((slot) => slot.start.toISOString().startsWith("2026-12-01T09"))).toBe(false);
  });

  it("skips time off", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    const timeOff = [{ start: new Date("2026-12-03T00:00:00Z"), end: new Date("2026-12-04T00:00:00Z") }];
    const slots = generateSlots({ ...london, timeOff, type: hour, from: now, to: new Date("2026-12-05T00:00:00Z"), now });
    expect(slots.some((slot) => slot.start.toISOString().startsWith("2026-12-03"))).toBe(false);
    expect(slots.some((slot) => slot.start.toISOString().startsWith("2026-12-04"))).toBe(true);
  });

  it("locks cover every 15-minute cell of a block", () => {
    const cells = cellsFor(new Date("2026-12-02T09:00:00Z"), new Date("2026-12-02T10:15:00Z"));
    expect(cells.map((cell) => cell.toISOString().slice(11, 16))).toEqual(["09:00", "09:15", "09:30", "09:45", "10:00"]);
  });
});
