import { describe, expect, it } from "vitest";

import { isSafeNextPath, loginPathFor, nextPathFor } from "./next-path";

describe("QA #35: return to the page after login, never an open redirect", () => {
  it("sends a student back to the finder link they followed", () => {
    expect(nextPathFor("student", "/university-finder?country=GB&level=masters")).toBe("/university-finder?country=GB&level=masters");
    expect(nextPathFor("student", "/documents")).toBe("/documents");
  });

  it.each([
    ["another website", "https://evil.example/"],
    ["protocol-relative", "//evil.example/x"],
    ["backslash trick", "/\\evil.example"],
    ["javascript", "javascript:alert(1)"],
    ["no leading slash", "dashboard"],
    ["the login page itself", "/login?next=/x"],
    ["an API route", "/api/v1/health"],
    ["encoded newline", "/dashboard%0d%0aSet-Cookie:x"],
    ["fragment", "/dashboard#x"],
    ["too long", `/${"a".repeat(400)}`],
    ["not a string", 42],
  ])("ignores %s", (_label, raw) => {
    expect(nextPathFor("student", raw)).toBe("/dashboard");
  });

  it("keeps each role inside its own area", () => {
    expect(nextPathFor("student", "/admin/users")).toBe("/dashboard");
    expect(nextPathFor("admin", "/admin/users")).toBe("/admin/users");
    expect(nextPathFor("admin", "/university-finder")).toBe("/admin/dashboard");
    expect(nextPathFor("partner", "/partner/programmes")).toBe("/partner/programmes");
    expect(nextPathFor("partner", "/mentor/dashboard")).toBe("/partner/dashboard");
    expect(nextPathFor("mentor", "/university-finder")).toBe("/mentor/dashboard");
    expect(nextPathFor("parent", "/university-finder")).toBe("/dashboard");
  });

  it("builds the login link, dropping unsafe pages", () => {
    expect(loginPathFor("/university-finder?country=GB")).toBe("/login?next=%2Funiversity-finder%3Fcountry%3DGB");
    expect(loginPathFor("//evil.example")).toBe("/login");
    expect(isSafeNextPath("/settings")).toBe(true);
  });
});
