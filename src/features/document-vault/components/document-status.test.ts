import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { slotStatus } from "./document-status";

describe("document slot status", () => {
  it("always gives a word, with colour only as an extra", () => {
    expect(slotStatus(false, null, true)).toEqual({ label: "Missing", tone: "danger" });
    expect(slotStatus(false, null, false)).toEqual({ label: "Not uploaded", tone: "neutral" });
    expect(slotStatus(true, null, true)).toEqual({ label: "Waiting for review", tone: "warning" });
    expect(slotStatus(true, "approved", true)).toEqual({ label: "Approved", tone: "success" });
    expect(slotStatus(true, "rejected", true)).toEqual({ label: "Needs a new upload", tone: "danger" });
    expect(slotStatus(true, "not_needed", false)).toEqual({ label: "Uploaded", tone: "neutral" });
    expect(slotStatus(true, "something_new", true).label).toBe("Waiting for review");
  });

  it("the documents page no longer claims files are virus-checked (owner, 2026-12-03)", () => {
    const page = readFileSync(fileURLToPath(new URL("../../../app/(portal)/documents/page.tsx", import.meta.url)), "utf8");
    expect(page).not.toMatch(/checked for viruses|virus-checked/i);
    expect(page).toContain("Your files are stored securely.");
  });
});
