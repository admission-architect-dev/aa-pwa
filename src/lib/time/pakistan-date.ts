import { DISPLAY_TIME_ZONE } from "./format-date";

const pakistanDateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: DISPLAY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Today's calendar date in Pakistan as YYYY-MM-DD (en-CA formats dates that way). */
export function pakistanDate(now: Date): string {
  return pakistanDateFormat.format(now);
}
