import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * The real UK base file (Discover Uni, 14 Dec 2026: 448 universities, 27,030 courses). It isn't in
 * the repo; it is kept next to it in catalogue-data/, so only some computers have it.
 */
const PATH = process.env.CATALOGUE_UK_FILE ?? resolve("../catalogue-data/uk/catalogue-GB-undergraduate-base.xlsx");
/** The tests' totals were counted from exactly this file. A new file needs new totals, then a new fingerprint. */
const SHA256 = "87c53e9798f86de53f327599f0268b4097fcb30240cfb90790cb4517186cf1ec";

/** Why the tests that need the file must be skipped, or null when it is the expected file. */
export function ukBaseFileProblem(path = PATH): string | null {
  if (!existsSync(path)) return "the UK base file isn't on this computer";
  const found = createHash("sha256").update(readFileSync(path)).digest("hex");
  return found === SHA256 ? null : "the UK base file isn't the 14 Dec 2026 version these totals were counted from";
}

export const readUkBaseFile = () => new Uint8Array(readFileSync(PATH));

/** The test group's name, with the reason when it is skipped; the reason is also printed. */
export function ukBaseFileTitle(title: string, problem: string | null): string {
  if (problem === null) return title;
  console.warn(`SKIPPED "${title}": ${problem}.`);
  return `${title} (skipped: ${problem})`;
}
