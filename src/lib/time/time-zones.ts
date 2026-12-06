/**
 * Time zones for a searchable picker: the IANA name is the value saved (as before), and the
 * label adds the current GMT offset, e.g. "Asia/Karachi (GMT+5)". Built on the server per
 * request, so offsets follow daylight saving.
 */
export type TimeZoneOption = { code: string; name: string };

/**
 * The zone's offset from UTC at `at`, in minutes. Worked out from the zone's wall-clock date and
 * time (plain numbers), not from ICU's time-zone names, so the label is the same on every machine
 * and ICU version (CI runners print zero offsets and zone names differently).
 */
export function offsetMinutes(zone: string, at: Date): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(at);
    const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)?.value);
    const wall = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
    const utc = Math.floor(at.getTime() / 1000) * 1000;
    const minutes = Math.round((wall - utc) / 60_000);
    return Number.isFinite(minutes) ? minutes : null;
  } catch {
    return null;
  }
}

/** "GMT", "GMT+5", "GMT+5:30", "GMT-3:30". */
export function gmtOffsetText(minutes: number): string {
  if (minutes === 0) return "GMT";
  const sign = minutes > 0 ? "+" : "-";
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  return `GMT${sign}${hours}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
}

function offsetOf(zone: string, at: Date): string | null {
  const minutes = offsetMinutes(zone, at);
  return minutes === null ? null : gmtOffsetText(minutes);
}

export function timeZoneLabel(zone: string, at: Date = new Date()): string {
  const offset = offsetOf(zone, at);
  const place = zone.replaceAll("_", " ");
  return offset ? `${place} (${offset})` : place;
}

/** Every zone the runtime knows, plus `include` (e.g. a saved zone missing from the list). */
export function timeZoneOptions(at: Date = new Date(), include: readonly string[] = []): TimeZoneOption[] {
  const zones = new Set<string>(Intl.supportedValuesOf("timeZone"));
  for (const zone of include) if (zone) zones.add(zone);
  return [...zones].sort((a, b) => a.localeCompare(b, "en")).map((zone) => ({ code: zone, name: timeZoneLabel(zone, at) }));
}
