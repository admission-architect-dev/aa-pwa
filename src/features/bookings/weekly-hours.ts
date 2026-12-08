import type { WeeklyRule } from "./slots";

/** Days in the order the hours editor lists them: Monday first, Sunday last (0 = Sunday). */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export const OVERLAP_MESSAGE = "These hours overlap. Change one before saving.";

/**
 * Days whose time ranges overlap (Mentor-Availability, QA #17). The hours form and the server's
 * save check (bookings.mentor-profile) both use this, so they always agree. Ranges that only touch (09:00–12:00 and 12:00–14:00) don't overlap, and a range
 * whose end isn't after its start is left to the server's own message.
 */
export function overlappingWeekdays(rules: readonly WeeklyRule[]): Set<number> {
  const days = new Set<number>();
  for (const weekday of new Set(rules.map((rule) => rule.weekday))) {
    const ranges = rules
      .filter((rule) => rule.weekday === weekday && rule.start && rule.end && rule.start < rule.end)
      .sort((a, b) => a.start.localeCompare(b.start));
    for (let index = 1; index < ranges.length; index += 1) {
      if (ranges[index]!.start < ranges[index - 1]!.end) days.add(weekday);
    }
  }
  return days;
}
