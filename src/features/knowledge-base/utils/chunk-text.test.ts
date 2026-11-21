import { describe, expect, it } from "vitest";

import { CHUNK_MAX_CHARS, chunkText } from "./chunk-text";

describe("chunkText (KB)", () => {
  it("chunks split on headings", () => {
    const chunks = chunkText("Intro words.\n\n## Fees\n\nFake fee text.\n\n### Deadlines\n\nFake deadline text.");
    expect(chunks.map((chunk) => chunk.section)).toEqual(["Introduction", "Fees", "Deadlines"]);
    expect(chunks[1]?.text).toBe("Fake fee text.");
  });

  it("chunks long text with overlap and a size limit", () => {
    const paragraph = Array.from({ length: 1500 }, (_, index) => `word${index}`).join(" ");
    const chunks = chunkText(`## Long\n\n${paragraph}`);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.text.length <= CHUNK_MAX_CHARS)).toBe(true);
    const lastWord = chunks[0]!.text.split(" ").at(-1)!;
    expect(chunks[1]!.text.split(" ")).toContain(lastWord);
    expect(chunks.at(-1)!.text.endsWith("word1499")).toBe(true);
  });

  it("returns nothing for an empty body", () => {
    expect(chunkText("  \n\n ")).toEqual([]);
  });
});
