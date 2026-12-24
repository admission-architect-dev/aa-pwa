import { toLocalParts } from "./zoned";

/** Dates on student pages are shown in Pakistan time. */
export const DISPLAY_TIME_ZONE = "Asia/Karachi";

// Written out, so it's "Sep" everywhere (some browsers' en-GB says "Sept").
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

type DateInput = string | Date | null | undefined;

function partsOf(value: DateInput): { day: number; month: number; year: number; time: string | null } | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") {
    // A calendar date ("2027-02-01") is a day, not an instant: shown as written, never shifted by a zone.
    const calendar = CALENDAR_DATE.exec(value);
    if (calendar) {
      const [, year, month, day] = calendar;
      return { year: Number(year), month: Number(month), day: Number(day), time: null };
    }
  }
  const instant = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(instant.getTime())) return null;
  const local = toLocalParts(instant, DISPLAY_TIME_ZONE);
  return { year: local.year, month: local.month, day: local.day, time: local.time };
}

/** "1 Feb 2027". Takes a calendar date ("2027-02-01"), an ISO time or a Date; instants in Pakistan time. */
export function formatDate(value: DateInput): string {
  const parts = partsOf(value);
  if (!parts || parts.month < 1 || parts.month > 12) return typeof value === "string" ? value : "";
  return `${parts.day} ${MONTHS[parts.month - 1]} ${parts.year}`;
}

/** "05:00 Pakistan time": a clock time for messages such as daily-limit resets (QA #11). */
export function formatPakistanTime(instant: Date): string {
  return `${toLocalParts(instant, DISPLAY_TIME_ZONE).time} Pakistan time`;
}

/** "5:00 am Pakistan time": the same clock time as people say it. */
export function formatPakistanTime12(instant: Date): string {
  const [hour = 0, minute = 0] = toLocalParts(instant, DISPLAY_TIME_ZONE).time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "am" : "pm"} Pakistan time`;
}

/** "1 Feb 2027, 14:30" in Pakistan time. A calendar date has no time, so it's just the date. */
export function formatDateTime(value: DateInput): string {
  const parts = partsOf(value);
  if (!parts) return typeof value === "string" ? value : "";
  return parts.time ? `${formatDate(value)}, ${parts.time}` : formatDate(value);
}
