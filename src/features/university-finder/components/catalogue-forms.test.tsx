import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SettingForm } from "@/features/settings/components/settings-form";

import { FEE_CURRENCIES } from "../constants/university.constants";
import { CourseForm, type CourseFormValues } from "./catalogue-forms";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("../server/actions", () => ({}));
vi.mock("@/features/settings/server/actions", () => ({}));

const saved = (currency: CourseFormValues["tuition"]) =>
  ({
    name: "MSc", level: "masters", subject: null, durationMonths: 12, intakes: [2], tuition: currency, englishIelts: null, englishNote: "", academicMinPercent: null, academicNote: "",
    deadline: null, courseUrl: "https://www.example.ac.nz/msc", internalNotes: "", active: true, entryRoute: null, qualificationType: null, campus: "", features: [],
  }) satisfies CourseFormValues;

describe("staff course form", () => {
  it("offers every tuition currency, including NZD, MYR and TRY", () => {
    const html = renderToStaticMarkup(<CourseForm universityId="u1" today="2026-12-31" />);
    const select = /<select name="currency"[\s\S]*?<\/select>/.exec(html)?.[0] ?? "";
    expect([...select.matchAll(/<option[^>]*>([^<]+)/g)].map(([, code]) => code)).toEqual([...FEE_CURRENCIES]);
    expect(FEE_CURRENCIES).toEqual(expect.arrayContaining(["NZD", "MYR", "TRY"]));
  });

  it.each(["NZD", "MYR", "TRY"] as const)("keeps a saved %s fee when the course is edited", (currency) => {
    const html = renderToStaticMarkup(<CourseForm universityId="u1" today="2026-12-31" initial={saved({ amountMinor: 40_000_50, currency, academicYear: "2027", sourceUrl: "https://www.example.ac.nz/fees", verifiedOn: "2026-12-01" })} />);
    expect(html).toContain(`<option selected="">${currency}</option>`);
    expect(html).toMatch(/name="fee"[^>]*value="40000.5"/);
  });
});

describe("exchange rate settings", () => {
  it("names the currency on each new rate, and says when it is per 100", () => {
    const label = (key: "fx.pkrPerNzd" | "fx.pkrPerMyr" | "fx.pkrPer100Try", value: number) => renderToStaticMarkup(<SettingForm settingKey={key} value={value} isDefault />);
    expect(label("fx.pkrPerNzd", 148)).toContain("Exchange rate: PKR per New Zealand dollar");
    expect(label("fx.pkrPerMyr", 66)).toContain("Exchange rate: PKR per Malaysian ringgit");
    expect(label("fx.pkrPer100Try", 536)).toContain("Exchange rate: PKR per 100 Turkish lira");
  });
});
