/**
 * Time zone maths with the built-in Intl API (BOOK-01: all calculations in
 * UTC, rules in the mentor's zone, daylight-saving handled). No date library.
 */

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export type LocalParts = { date: string; time: string; weekday: number; year: number; month: number; day: number; hour: number; minute: number };

/** What a UTC instant looks like on the wall clock in a time zone. */
export function toLocalParts(instant: Date, timeZone: string): LocalParts {
  const parts = Object.fromEntries(formatterFor(timeZone).formatToParts(instant).map((part) => [part.type, part.value]));
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday: WEEKDAYS[parts.weekday ?? "Sun"] ?? 0,
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** The zone's offset from UTC at an instant, in minutes (e.g. +300 for Asia/Karachi). */
export function offsetMinutes(instant: Date, timeZone: string): number {
  const local = toLocalParts(instant, timeZone);
  const asUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
  return Math.round((asUtc - Math.floor(instant.getTime() / 60_000) * 60_000) / 60_000);
}

/**
 * The UTC instant for a wall-clock time in a zone, or null when that time
 * doesn't exist (skipped by a spring-forward change). For a repeated time
 * (autumn change) the earlier instant is returned.
 */
export function localToUtc(date: string, time: string, timeZone: string): Date | null {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  if (!year || !month || !day || hour === undefined || minute === undefined) return null;
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  // Try both offsets around the guess; keep the earliest that round-trips.
  const first = wall - offsetMinutes(new Date(wall), timeZone) * 60_000;
  const candidates = [first, wall - offsetMinutes(new Date(first), timeZone) * 60_000, first - 60 * 60_000, first + 60 * 60_000].sort((a, b) => a - b);
  for (const candidate of candidates) {
    const back = toLocalParts(new Date(candidate), timeZone);
    if (back.date === date && back.time === time) return new Date(candidate);
  }
  return null;
}

/** "2026-03-29" plus n days, as a date string (calendar maths, no zone). */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days)).toISOString().slice(0, 10);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    formatterFor(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** "15 Dec 2026, 10:00 (Asia/Karachi)" for emails and notifications. */
export function formatInZone(instant: Date, timeZone: string): string {
  const text = new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "medium", timeStyle: "short" }).format(instant);
  return `${text} (${timeZone})`;
}
