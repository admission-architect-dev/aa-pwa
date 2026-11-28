import { describe, expect, it } from "vitest";

import { appSecretFor } from "./auth";

describe("QA bug #22: the app secret never silently falls back outside local", () => {
  it("uses AUTH_SECRET when it is set", () => {
    expect(appSecretFor({ appEnv: "staging", authSecret: "s".repeat(40) })).toBe("s".repeat(40));
  });

  it("uses the built-in development secret only in development and test", () => {
    expect(appSecretFor({ appEnv: "development", authSecret: null })).toMatch(/local/);
    expect(appSecretFor({ appEnv: "test", authSecret: null })).toMatch(/local/);
  });

  it("refuses in staging and production (e.g. during the build, where AUTH_SECRET is blanked)", () => {
    expect(() => appSecretFor({ appEnv: "staging", authSecret: null })).toThrow(/AUTH_SECRET/);
    expect(() => appSecretFor({ appEnv: "production", authSecret: null })).toThrow(/AUTH_SECRET/);
  });
});
