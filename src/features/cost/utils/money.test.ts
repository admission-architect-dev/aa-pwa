import { describe, expect, it } from "vitest";

import { formatMoney, minorToPounds, poundsToMinor } from "./money";

describe("COST-01 money parsing", () => {
  it.each([
    ["19.99", 1999],
    ["0.07", 7],
    ["1.1", 110],
    ["120", 12000],
    [" 45.50 ", 4550],
    ["0", 0],
    ["999999.99", 99_999_999],
  ])("reads %s as %i pence, exactly", (text, minor) => {
    expect(poundsToMinor(text)).toBe(minor);
  });

  it.each(["", "12.345", "1e3", "-5", "+5", "£10", "1,000", "abc", ".5", "5.", "1000000", "NaN", "Infinity"])("refuses %j", (text) => {
    expect(poundsToMinor(text)).toBeNull();
  });

  it("writes pence back as pounds for the editor", () => {
    expect(minorToPounds(1999)).toBe("19.99");
    expect(minorToPounds(7)).toBe("0.07");
    expect(minorToPounds(12000)).toBe("120.00");
  });

  it("formats money for display", () => {
    expect(formatMoney(120000, "GBP")).toBe("£1,200");
    expect(formatMoney(1999, "GBP")).toBe("£19.99");
  });
});
