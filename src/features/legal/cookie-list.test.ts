import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { COOKIE_LIST } from "./cookie-list";

/** All source files outside tests, as text. */
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [readFileSync(path, "utf8")] : [];
  });
}

describe("SRD 5.4 Privacy Policy cookie table", () => {
  const listed = COOKIE_LIST.map((cookie) => cookie.name).join(" ");

  it("lists every cookie the app sets by name", () => {
    const code = sourceFiles(join(process.cwd(), "src")).join("\n");
    // Our own cookie-name constants (export const X_COOKIE = "aa_…").
    const ownCookies = [...code.matchAll(/export const \w*COOKIE\w* = "([^"]+)"/g)].map((match) => match[1]);
    expect(ownCookies.length).toBeGreaterThan(0);
    for (const name of ownCookies) expect(listed).toContain(name);
    // Better Auth's session cookie (prefix "aa") and our local-storage key.
    expect(listed).toContain("aa.session_token");
    expect(code).toContain('"aa.session-refreshed-at"');
    expect(listed).toContain("aa.session-refreshed-at");
  });

  it("has no analytics or advertising scripts, so no consent banner is needed", () => {
    const code = sourceFiles(join(process.cwd(), "src")).join("\n");
    expect(code).not.toMatch(/googletagmanager|gtag\(|plausible\.io|facebook\.net|clarity\.ms|hotjar/i);
  });
});
