import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { DateField, isImpossibleDate, joinDateValue, splitDateValue } from "./date-field";

const hidden = (html: string, name: string) => new RegExp(`<input type="hidden" name="${name}" value="([^"]*)"/>`).exec(html)?.[1];

describe("shared date picker", () => {
  it("shows day, month (by name) and year in that order, whatever the browser language", () => {
    const html = renderToStaticMarkup(<DateField name="deadline" label="Deadline" defaultValue="2027-02-01" />);
    expect(html.indexOf('aria-label="Day"')).toBeLessThan(html.indexOf('aria-label="Month"'));
    expect(html.indexOf('aria-label="Month"')).toBeLessThan(html.indexOf('aria-label="Year"'));
    expect(html).toContain('<option value="2" selected="">February</option>');
    expect(hidden(html, "deadline")).toBe("2027-02-01");
    expect(html).toContain("<legend");
  });

  it("with time: 24-hour boxes and the same value as datetime-local", () => {
    const html = renderToStaticMarkup(<DateField name="at" label="When" withTime defaultValue="2027-02-01T14:30" />);
    expect(html).toContain('aria-label="Hour (24-hour)"');
    expect(html).toContain('<option value="14" selected="">14</option>');
    expect(hidden(html, "at")).toBe("2027-02-01T14:30");
    expect(html).not.toMatch(/AM|PM/);
  });

  it("sends nothing until complete, and never an impossible date", () => {
    expect(hidden(renderToStaticMarkup(<DateField name="d" label="D" />), "d")).toBe("");
    expect(joinDateValue({ day: "1", month: "2", year: "", hour: "", minute: "" }, false)).toBe("");
    expect(joinDateValue({ day: "31", month: "2", year: "2027", hour: "", minute: "" }, false)).toBe("");
    expect(isImpossibleDate({ day: "31", month: "2", year: "2027", hour: "", minute: "" })).toBe(true);
    expect(joinDateValue({ day: "29", month: "2", year: "2028", hour: "", minute: "" }, false)).toBe("2028-02-29");
    expect(joinDateValue({ day: "5", month: "3", year: "2027", hour: "9", minute: "" }, true)).toBe("2027-03-05T09:00");
    expect(joinDateValue({ day: "5", month: "3", year: "2027", hour: "", minute: "" }, true)).toBe("");
  });

  it("reads the old values back", () => {
    expect(splitDateValue("2027-12-09")).toEqual({ day: "9", month: "12", year: "2027", hour: "", minute: "" });
    expect(splitDateValue("")).toEqual({ day: "", month: "", year: "", hour: "", minute: "" });
  });

  it("shows the server's message", () => {
    const html = renderToStaticMarkup(<DateField name="d" label="D" error="Choose a date" />);
    expect(html).toContain("Choose a date");
    expect(html).toContain('aria-invalid="true"');
  });
});
