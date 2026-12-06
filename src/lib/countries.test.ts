import { describe, expect, it } from "vitest";

import { countryCodeFor, countryNameOf, countryOptions } from "./countries";

describe("countries", () => {
  const options = countryOptions();

  it("lists the 249 ISO 3166-1 countries by full name, sorted", () => {
    expect(options).toHaveLength(249);
    expect(options.find((option) => option.code === "GB")?.name).toBe("United Kingdom");
    expect(options.find((option) => option.code === "PK")?.name).toBe("Pakistan");
    const names = options.map((option) => option.name);
    expect([...names].sort((a, b) => a.localeCompare(b, "en"))).toEqual(names);
  });

  it("leaves out codes that aren't countries", () => {
    const codes = new Set(options.map((option) => option.code));
    for (const code of ["UK", "EU", "UN", "ZZ", "XK", "YU"]) expect(codes.has(code)).toBe(false);
  });

  it("turns a picked name or a typed code into the 2-letter code", () => {
    expect(countryCodeFor("United Kingdom", options)).toBe("GB");
    expect(countryCodeFor("  canada ", options)).toBe("CA");
    expect(countryCodeFor("pk", options)).toBe("PK");
    expect(countryCodeFor("Narnia", options)).toBeNull();
    expect(countryCodeFor("", options)).toBeNull();
    expect(countryNameOf("ca", options)).toBe("Canada");
    expect(countryNameOf("QQ", options)).toBe("QQ");
  });
});
