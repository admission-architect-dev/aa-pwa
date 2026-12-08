import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("../server/actions", () => ({}));

import { countryOptions } from "@/lib/countries";
import { timeZoneOptions } from "@/lib/time/time-zones";

import { MentorProfileForm, TimeOffForm } from "./booking-forms";
import { OVERLAP_MESSAGE, overlappingWeekdays } from "../weekly-hours";

describe("overlapping weekly hours (QA #17, shared by the form and the server)", () => {
  it("finds days whose ranges overlap", () => {
    expect([...overlappingWeekdays([{ weekday: 3, start: "09:00", end: "12:00" }, { weekday: 3, start: "11:00", end: "14:00" }])]).toEqual([3]);
  });

  it("lets ranges touch, and ignores other days", () => {
    expect(overlappingWeekdays([{ weekday: 1, start: "09:00", end: "12:00" }, { weekday: 1, start: "12:00", end: "14:00" }, { weekday: 2, start: "10:00", end: "11:00" }]).size).toBe(0);
  });

  it("finds a range inside another, whatever the order", () => {
    expect(overlappingWeekdays([{ weekday: 5, start: "13:00", end: "14:00" }, { weekday: 5, start: "09:00", end: "17:00" }]).has(5)).toBe(true);
  });

  it("leaves end-before-start to the server's own message", () => {
    expect(overlappingWeekdays([{ weekday: 4, start: "17:00", end: "09:00" }, { weekday: 4, start: "10:00", end: "11:00" }]).size).toBe(0);
  });
});

const zones = timeZoneOptions(new Date("2026-12-05T00:00:00Z"), ["Asia/Karachi"]);
const countries = countryOptions();
const initial = { headline: "", bio: "", destinations: ["GB"], timeZone: "Asia/Karachi", weeklyRules: [] as { weekday: number; start: string; end: string }[] };

describe("availability form (Mentor-Availability)", () => {
  it("keeps the field names the save action reads", () => {
    const html = renderToStaticMarkup(<MentorProfileForm initial={initial} timeZones={zones} countries={countries} />);
    for (const name of ["headline", "bio", "destinations", "timeZone"]) expect(html).toContain(`name="${name}"`);
    expect(html).toContain('value="GB"');
    expect(html).toContain("United Kingdom");
    expect(html).toContain("Save profile and hours");
  });

  it("uses the country chips and the searchable time zone box, with the same values", () => {
    const html = renderToStaticMarkup(<MentorProfileForm initial={{ ...initial, destinations: ["GB", "CA"] }} timeZones={zones} countries={countries} />);
    expect(html).toContain('<input type="hidden" name="destinations" value="GB, CA"/>');
    expect(html).toContain('aria-label="Remove Canada"');
    expect(html).not.toContain("2-letter code");
    expect(html).toContain('<input type="hidden" name="timeZone" value="Asia/Karachi"/>');
    expect(html).toContain('value="Asia/Karachi (GMT+5)"');
  });

  it("lists every day, Monday first, with Not available when empty", () => {
    const html = renderToStaticMarkup(<MentorProfileForm initial={{ ...initial, weeklyRules: [{ weekday: 1, start: "09:00", end: "17:00" }] }} timeZones={zones} countries={countries} />);
    expect(html.indexOf(">Monday<")).toBeLessThan(html.indexOf(">Sunday<"));
    expect(html.match(/Not available/g)).toHaveLength(6);
    expect(html).toContain('aria-label="Monday from"');
  });

  it("shows the overlap message on that day, in words", () => {
    const weeklyRules = [{ weekday: 3, start: "09:00", end: "12:00" }, { weekday: 3, start: "11:00", end: "14:00" }];
    const html = renderToStaticMarkup(<MentorProfileForm initial={{ ...initial, weeklyRules }} timeZones={zones} countries={countries} />);
    expect(html).toContain(OVERLAP_MESSAGE);
    expect(html).toContain('aria-describedby="overlap-3"');
    expect(html).toContain('aria-invalid="true"');
  });

  it("time off keeps its fields", () => {
    const html = renderToStaticMarkup(<TimeOffForm />);
    for (const name of ["start", "end", "note"]) expect(html).toContain(`name="${name}"`);
  });
});
