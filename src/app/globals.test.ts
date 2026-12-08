import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./globals.css", import.meta.url)), "utf8").toLowerCase();

/** Brand tokens from docs/design/README.md (approved direction A, Dec 2026). */
const TOKENS: Record<string, string> = {
  "--color-ink": "#0f2238",
  "--color-ink-muted": "#4a5d70",
  "--color-canvas": "#f4f7fa",
  "--color-line": "#e3eaf1",
  "--color-brand": "#0f3152",
  "--color-brand-strong": "#0b2540",
  "--color-accent": "#cfa96e",
  "--color-link": "#1d5687",
  "--color-gold-ink": "#8a6a2f",
  "--color-success": "#1c6b3f",
  "--color-success-soft": "#e3f3ea",
  "--color-warning": "#8a5a00",
  "--color-warning-soft": "#fbf0dc",
  "--color-danger": "#a8231a",
  "--color-danger-soft": "#fdecea",
};

describe("design tokens (globals.css)", () => {
  it.each(Object.entries(TOKENS))("%s is %s", (name, value) => {
    expect(css).toContain(`${name}: ${value};`);
  });

  it("no longer uses the placeholder teal", () => {
    expect(css).not.toContain("#087e8b");
  });

  it("has the arch shape utility", () => {
    expect(css).toContain("999px 999px 32px 32px");
  });
});
