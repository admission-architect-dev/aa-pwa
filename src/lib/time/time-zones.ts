/**
 * Time zones for a searchable picker: the IANA name is the value saved (as before), and the
 * label adds the current GMT offset, e.g. "Asia/Karachi (GMT+5)". Built on the server per
 * request, so offsets follow daylight saving.
 */
export type TimeZoneOption = { code: string; name: string };

function offsetOf(zone: string, at: Date): string | null {
  try {
    const part = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "shortOffset" }).formatToParts(at).find((item) => item.type === "timeZoneName");
    return part?.value ?? null;
  } catch {
    return null;
  }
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
