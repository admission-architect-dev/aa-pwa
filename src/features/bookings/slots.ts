import { addDays, localToUtc, toLocalParts } from "@/lib/time/zoned";

/**
 * BOOK-01: free slots from a mentor's weekly rules (in their own zone), minus
 * time off, existing bookings and holds (with their buffers), the notice period
 * and the advance window. Pure: every input is passed in, all output is UTC.
 */
export const SLOT_STEP_MINUTES = 15;

export type WeeklyRule = { weekday: number; start: string; end: string };
export type TimeRange = { start: Date; end: Date };
export type SlotRules = {
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
};
export type Slot = { start: Date; end: Date; blockStart: Date; blockEnd: Date };

const MINUTE = 60_000;

function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

/** The block a booking occupies: the session plus its buffers. */
export function blockFor(start: Date, rules: Pick<SlotRules, "durationMinutes" | "bufferBeforeMinutes" | "bufferAfterMinutes">): Slot {
  const end = new Date(start.getTime() + rules.durationMinutes * MINUTE);
  return {
    start,
    end,
    blockStart: new Date(start.getTime() - rules.bufferBeforeMinutes * MINUTE),
    blockEnd: new Date(end.getTime() + rules.bufferAfterMinutes * MINUTE),
  };
}

export function generateSlots(input: {
  rules: readonly WeeklyRule[];
  timeZone: string;
  timeOff: readonly TimeRange[];
  busy: readonly TimeRange[];
  type: SlotRules;
  from: Date;
  to: Date;
  now: Date;
}): Slot[] {
  const { type, now } = input;
  const earliest = new Date(Math.max(input.from.getTime(), now.getTime() + type.minNoticeHours * 60 * MINUTE));
  const latest = new Date(Math.min(input.to.getTime(), now.getTime() + type.maxAdvanceDays * 24 * 60 * MINUTE));
  if (earliest.getTime() >= latest.getTime()) return [];

  const slots: Slot[] = [];
  const seen = new Set<number>();
  // Walk the mentor's local calendar days that overlap [earliest, latest].
  let day = addDays(toLocalParts(earliest, input.timeZone).date, -1);
  const lastDay = addDays(toLocalParts(latest, input.timeZone).date, 1);
  for (let guard = 0; day <= lastDay && guard < 400; guard += 1, day = addDays(day, 1)) {
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    for (const rule of input.rules) {
      if (rule.weekday !== weekday) continue;
      const windowStart = localToUtc(day, rule.start, input.timeZone);
      const windowEnd = rule.end === "24:00" ? localToUtc(addDays(day, 1), "00:00", input.timeZone) : localToUtc(day, rule.end, input.timeZone);
      if (!windowStart || !windowEnd || windowEnd <= windowStart) continue;
      for (let t = windowStart.getTime(); t + type.durationMinutes * MINUTE <= windowEnd.getTime(); t += SLOT_STEP_MINUTES * MINUTE) {
        if (seen.has(t)) continue;
        const slot = blockFor(new Date(t), type);
        if (slot.start < earliest || slot.start > latest) continue;
        const block = { start: slot.blockStart, end: slot.blockEnd };
        if (input.timeOff.some((off) => overlaps({ start: slot.start, end: slot.end }, off))) continue;
        if (input.busy.some((busy) => overlaps(block, busy))) continue;
        seen.add(t);
        slots.push(slot);
      }
    }
  }
  return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** The 15-minute cells a block covers (BOOK-02 lock keys). */
export function cellsFor(blockStart: Date, blockEnd: Date): Date[] {
  const cells: Date[] = [];
  const first = Math.floor(blockStart.getTime() / (SLOT_STEP_MINUTES * MINUTE)) * SLOT_STEP_MINUTES * MINUTE;
  for (let t = first; t < blockEnd.getTime(); t += SLOT_STEP_MINUTES * MINUTE) cells.push(new Date(t));
  return cells;
}
