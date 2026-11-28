import { describe, expect, it } from "vitest";

import { createDocumentPdf, wrapPdfText } from "./pdf";

describe("R100 multi-page PDF writer", () => {
  it("wraps long text inside the page width", () => {
    const lines = wrapPdfText("word ".repeat(200), 10, false, 495);
    expect(lines.length).toBeGreaterThan(5);
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(90);
  });

  it("adds pages as needed, draws signature strokes and keeps typographic quotes readable", () => {
    const blocks = Array.from({ length: 120 }, (_, i) => ({ kind: "text" as const, text: `Line ${i} – “quoted” and it’s fine` }));
    const pdf = Buffer.from(createDocumentPdf([...blocks, { kind: "strokes", strokes: [[[0, 0], [600, 200]]] }], "Test (form)")).toString("latin1");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf).toMatch(/\/Count [2-9]/);
    expect(pdf).toContain("page 1 of");
    expect(pdf).toContain("Line 0 - \"quoted\" and it's fine");
    expect(pdf).toMatch(/ m\n.* l\nS/);
    expect(pdf).toContain(String.raw`/Title (Test \(form\))`);
  });
});
