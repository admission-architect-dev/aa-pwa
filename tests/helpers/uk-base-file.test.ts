import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

import { ukBaseFileProblem, ukBaseFileTitle } from "./uk-base-file";

it("says why the UK base file tests are skipped when the file is missing or different", () => {
  const dir = mkdtempSync(join(tmpdir(), "uk-base-"));
  try {
    const path = join(dir, "uk.xlsx");
    expect(ukBaseFileProblem(path)).toMatch(/isn't on this computer/);
    writeFileSync(path, "another version");
    expect(ukBaseFileProblem(path)).toMatch(/isn't the 14 Dec 2026 version/);
  } finally {
    rmSync(dir, { recursive: true });
  }
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  expect(ukBaseFileTitle("UK file", "it is missing")).toBe("UK file (skipped: it is missing)");
  expect(warn).toHaveBeenCalledWith('SKIPPED "UK file": it is missing.');
  expect(ukBaseFileTitle("UK file", null)).toBe("UK file");
  warn.mockRestore();
});
