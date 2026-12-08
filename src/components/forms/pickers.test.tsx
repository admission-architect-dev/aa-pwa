import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { countryOptions } from "@/lib/countries";

import { timeZoneOptions } from "@/lib/time/time-zones";

import { CountryChips, CountrySelect, SearchSelect, TextChips } from "./pickers";

const options = countryOptions();
const hidden = (html: string, name: string) => new RegExp(`<input type="hidden" name="${name}" value="([^"]*)"/>`).exec(html)?.[1];

describe("profile pickers keep the original fields", () => {
  it("country of residence shows the full name and still sends the 2-letter code", () => {
    const html = renderToStaticMarkup(<CountrySelect name="countryCode" label="Country of residence" defaultCode="PK" options={options} />);
    expect(html).toMatch(/<input type="text"[^>]*value="Pakistan"/);
    expect(hidden(html, "countryCode")).toBe("PK");
    expect(html).toContain('<option value="United Kingdom">');
    expect(renderToStaticMarkup(<CountrySelect name="countryCode" label="Country" defaultCode={null} options={options} />)).toMatch(/name="countryCode" value=""/);
  });

  it("shows the server's message under the country box", () => {
    const html = renderToStaticMarkup(<CountrySelect name="countryCode" label="Country" defaultCode={null} options={options} error="Use a 2-letter country code, e.g. PK" />);
    expect(html).toContain("Use a 2-letter country code, e.g. PK");
    expect(html).toContain('aria-invalid="true"');
  });

  it("countries considered: chips with Remove buttons, sending 'GB, CA' as before", () => {
    const html = renderToStaticMarkup(
      <CountryChips name="targetCountries" label="Countries you're considering" hint="Pick up to 10." max={10} noun="country" defaultCodes={["GB", "CA"]} options={options} />,
    );
    expect(hidden(html, "targetCountries")).toBe("GB, CA");
    expect(html).toContain('aria-label="Remove United Kingdom"');
    expect(html).toContain('aria-label="Remove Canada"');
    expect(html).toMatch(/Add<span class="sr-only"> country<\/span>/);
  });

  it("stops at the limit: the box is disabled at 10 countries", () => {
    const ten = options.slice(0, 10).map((option) => option.code);
    const html = renderToStaticMarkup(<CountryChips name="targetCountries" label="Countries" hint="Pick up to 10." max={10} noun="country" defaultCodes={ten} options={options} />);
    expect(html).toMatch(/<input [^>]*disabled=""[^>]*placeholder="You&#x27;ve chosen 10"/);
  });

  it("subjects: chips sending 'Computer Science, Data Science' as before, up to 3", () => {
    const html = renderToStaticMarkup(
      <TextChips name="majors" label="Subjects" hint="Add one at a time, up to 3." max={3} noun="subject" defaultValues={["Computer Science", "Data Science"]} placeholder="e.g. Computer Science" />,
    );
    expect(hidden(html, "majors")).toBe("Computer Science, Data Science");
    expect(html).toContain('aria-label="Remove Data Science"');
    expect(html).not.toMatch(/<input [^>]*disabled=""[^>]*placeholder/);
  });

  it("time zone: shows a label with the offset and still sends the IANA name", () => {
    // Fixed date, and the zones passed in explicitly, so it doesn't depend on which zones the
    // runtime lists (ICU differs between machines and CI).
    const zones = timeZoneOptions(new Date("2026-12-05T00:00:00Z"), ["Asia/Karachi", "Europe/London"]);
    const html = renderToStaticMarkup(<SearchSelect name="timeZone" label="Your time zone" defaultCode="Asia/Karachi" options={zones} placeholder="Start typing" />);
    expect(html).toMatch(/<input type="text"[^>]*value="Asia\/Karachi \(GMT\+5\)"/);
    expect(hidden(html, "timeZone")).toBe("Asia/Karachi");
    expect(html).toContain('<option value="Europe/London (GMT)">');
  });
});
