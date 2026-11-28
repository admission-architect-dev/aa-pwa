/**
 * A minimal one-page PDF writer for invoices (PAY-07): left-aligned lines of
 * text in Helvetica. No package needed. Text is limited to printable Latin-1
 * and escaped, so values can't break the PDF syntax.
 */
export type PdfLine = { text: string; size?: number; bold?: boolean; gapBefore?: number };

function escapePdfText(text: string): string {
  return text
    // Typographic quotes and dashes have plain stand-ins; anything else outside Latin-1 becomes "?".
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

export function createTextPdf(lines: readonly PdfLine[], title: string): Uint8Array {
  const pageHeight = 842;
  let y = pageHeight - 60;
  const commands: string[] = ["BT"];
  for (const line of lines) {
    const size = line.size ?? 11;
    y -= (line.gapBefore ?? 0) + size + 5;
    if (y < 40) break;
    commands.push(`/${line.bold ? "F2" : "F1"} ${size} Tf`, `1 0 0 1 50 ${y} Tm`, `(${escapePdfText(line.text)}) Tj`);
  }
  commands.push("ET");
  const stream = commands.join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    `<< /Title (${escapePdfText(title)}) /Producer (Admission Architect) >>`,
  ];

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body, "latin1"));
}

// ─── Multi-page documents (R100 signed client forms) ───────────────────────

export type PdfBlock =
  | { kind: "text"; text: string; size?: number; bold?: boolean; gapBefore?: number; indent?: number }
  /** Pen strokes in a 600 × 200 box, drawn at 40% size (240 × 80 pt). */
  | { kind: "strokes"; strokes: readonly (readonly (readonly [number, number])[])[]; gapBefore?: number };

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 50;
const STROKE_SCALE = 0.4;
const STROKE_BOX_HEIGHT = 200 * STROKE_SCALE;

/**
 * Splits text into lines that fit `width` points. Helvetica glyphs average
 * about 0.5 em; 0.55 em (0.58 bold) keeps lines inside the margin.
 */
export function wrapPdfText(text: string, size: number, bold: boolean, width: number): string[] {
  const maxChars = Math.max(10, Math.floor(width / (size * (bold ? 0.58 : 0.55))));
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (!line) line = word;
    else if (line.length + 1 + word.length <= maxChars) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
    while (line.length > maxChars) {
      lines.push(line.slice(0, maxChars));
      line = line.slice(maxChars);
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function strokeCommands(strokes: readonly (readonly (readonly [number, number])[])[], left: number, top: number): string {
  const commands = ["q 0.09 0.22 0.37 RG 1.4 w 1 J 1 j"];
  for (const stroke of strokes) {
    const [first, ...rest] = stroke;
    if (!first) continue;
    const at = ([x, y]: readonly [number, number]) => `${(left + x * STROKE_SCALE).toFixed(1)} ${(top - y * STROKE_SCALE).toFixed(1)}`;
    commands.push(`${at(first)} m`);
    // A single dot still shows: a very short line.
    for (const p of rest.length ? rest : [[first[0] + 1, first[1]] as const]) commands.push(`${at(p)} l`);
    commands.push("S");
  }
  commands.push("Q");
  return commands.join("\n");
}

/** A multi-page A4 PDF with wrapped text and drawn signatures. No package needed. */
export function createDocumentPdf(blocks: readonly PdfBlock[], title: string): Uint8Array {
  const pages: string[][] = [[]];
  let y = PAGE_HEIGHT - MARGIN;
  const newPage = () => {
    pages.push([]);
    y = PAGE_HEIGHT - MARGIN;
  };
  const current = () => pages[pages.length - 1] ?? [];

  for (const block of blocks) {
    if (block.kind === "strokes") {
      y -= block.gapBefore ?? 4;
      if (y - STROKE_BOX_HEIGHT < MARGIN) newPage();
      current().push(strokeCommands(block.strokes, MARGIN, y));
      y -= STROKE_BOX_HEIGHT;
      continue;
    }
    const size = block.size ?? 10;
    const indent = block.indent ?? 0;
    const lines = wrapPdfText(block.text, size, block.bold ?? false, PAGE_WIDTH - 2 * MARGIN - indent);
    y -= block.gapBefore ?? 0;
    for (const line of lines) {
      y -= size + 4;
      if (y < MARGIN) {
        newPage();
        y -= size + 4;
      }
      current().push(`BT /${block.bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${MARGIN + indent} ${y.toFixed(1)} Tm (${escapePdfText(line)}) Tj ET`);
    }
  }
  pages.forEach((commands, index) => {
    commands.push(`BT /F1 8 Tf 1 0 0 1 ${MARGIN} 25 Tm (${escapePdfText(`${title} - page ${index + 1} of ${pages.length}`)}) Tj ET`);
  });

  // 1 catalog, 2 pages, 3-4 fonts, then a page and its contents per page, then info.
  const pageIds = pages.map((_, index) => 5 + index * 2);
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  ];
  pages.forEach((commands, index) => {
    const stream = commands.join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + index * 2} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
    );
  });
  objects.push(`<< /Title (${escapePdfText(title)}) /Producer (Admission Architect) >>`);

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(body, "latin1"));
}
