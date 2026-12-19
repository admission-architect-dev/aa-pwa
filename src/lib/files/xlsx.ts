import { inflateRawSync } from "node:zlib";

import { createZip } from "./zip";

/**
 * A minimal .xlsx reader and writer (catalogue import), without adding a package.
 * Reads cell values only (no formulas, styles or merged cells): what Excel saves as the
 * cached value is what we get. Limits stop zip bombs and oversized files before they
 * are inflated.
 */
export type CellValue = string | number | boolean | null;
export type SheetRow = { /** Excel row number (1-based), for error messages. */ row: number; cells: CellValue[] };
export type Workbook = Map<string, SheetRow[]>;

export class XlsxError extends Error {}

const LIMITS = {
  maxEntries: 5_000,
  /** Total uncompressed bytes we are willing to inflate (a 50,000-course sheet is about 80 MB of XML). */
  maxUncompressedBytes: 400 * 1024 * 1024,
  /** Columns per row (XFD is 16,384). */
  maxColumns: 16_384,
};

type ZipEntry = { name: string; method: number; compressedSize: number; uncompressedSize: number; offset: number };

function centralDirectory(zip: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // End of central directory: the last 22 bytes, plus up to 65,535 bytes of comment.
  let end = -1;
  for (let offset = zip.length - 22; offset >= Math.max(0, zip.length - 22 - 65_535); offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      end = offset;
      break;
    }
  }
  if (end < 0) throw new XlsxError("This isn't an Excel .xlsx file.");
  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  if (count > LIMITS.maxEntries || count === 0xffff || offset === 0xffffffff) throw new XlsxError("This file is too large or not a normal .xlsx file.");
  const decoder = new TextDecoder();
  const entries = new Map<string, ZipEntry>();
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > zip.length || view.getUint32(offset, true) !== 0x02014b50) throw new XlsxError("This .xlsx file is damaged.");
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(zip.subarray(offset + 46, offset + 46 + nameLength));
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) throw new XlsxError("This file is too large.");
    entries.set(name, { name, method, compressedSize, uncompressedSize, offset: localOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

class ZipReader {
  private readonly entries: Map<string, ZipEntry>;
  private inflated = 0;
  private readonly zip: Uint8Array;
  // Spelled out (no parameter property) so plain Node can run this file for the laptop script.
  constructor(zip: Uint8Array) {
    this.zip = zip;
    this.entries = centralDirectory(zip);
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  text(name: string): string {
    const entry = this.entries.get(name);
    if (!entry) throw new XlsxError(`This .xlsx file is missing ${name}.`);
    const view = new DataView(this.zip.buffer, this.zip.byteOffset, this.zip.byteLength);
    if (entry.offset + 30 > this.zip.length || view.getUint32(entry.offset, true) !== 0x04034b50) throw new XlsxError("This .xlsx file is damaged.");
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    const data = this.zip.subarray(start, start + entry.compressedSize);
    const budget = LIMITS.maxUncompressedBytes - this.inflated;
    if (entry.uncompressedSize > budget) throw new XlsxError("This file is too large to import.");
    let bytes: Uint8Array;
    if (entry.method === 0) bytes = data;
    else if (entry.method === 8) {
      try {
        // maxOutputLength stops a lying size header (zip bomb) as well.
        bytes = inflateRawSync(data, { maxOutputLength: Math.max(1, budget) });
      } catch {
        throw new XlsxError("This .xlsx file is damaged or too large.");
      }
    } else throw new XlsxError("This .xlsx file uses a compression we can't read. Save it again from Excel.");
    this.inflated += bytes.length;
    return new TextDecoder().decode(bytes);
  }
}

// ─── XML helpers (the OOXML parts are machine-written, so a careful scan is enough) ───

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

export function decodeXml(text: string): string {
  return text
    .replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, entity: string) => {
      if (entity.startsWith("#x")) return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
      if (entity.startsWith("#")) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
      return ENTITIES[entity] ?? "";
    })
    .replace(/_x([0-9a-fA-F]{4})_/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of tag.matchAll(/([\w:]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    const name = match[1] ?? "";
    result[name.includes(":") ? name.slice(name.indexOf(":") + 1) : name] = decodeXml(match[3] ?? match[4] ?? "");
  }
  return result;
}

/** All text runs in a shared string or inline string (phonetic hints left out). */
function runText(xml: string): string {
  const withoutPhonetic = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let text = "";
  for (const match of withoutPhonetic.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)) text += decodeXml(match[1] ?? "");
  return text;
}

/** "AB" → 27 (0-based column index). */
function columnIndex(letters: string): number {
  let index = 0;
  for (const letter of letters) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function resolveTarget(target: string): string {
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

function parseSheet(xml: string, shared: readonly string[]): SheetRow[] {
  const rows: SheetRow[] = [];
  const data = xml.slice(Math.max(0, xml.indexOf("<sheetData")));
  let nextRow = 1;
  for (const rowMatch of data.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowAttributes = attributes(rowMatch[1] ?? "");
    const rowNumber = rowAttributes.r ? Number(rowAttributes.r) : nextRow;
    nextRow = rowNumber + 1;
    const cells: CellValue[] = [];
    let nextColumn = 0;
    for (const cellMatch of (rowMatch[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const cell = attributes(cellMatch[1] ?? "");
      const reference = /^([A-Z]+)\d*$/.exec(cell.r ?? "");
      const column = reference?.[1] ? columnIndex(reference[1]) : nextColumn;
      nextColumn = column + 1;
      if (column >= LIMITS.maxColumns) throw new XlsxError("A sheet has too many columns.");
      const inner = cellMatch[2] ?? "";
      const raw = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      let value: CellValue = null;
      switch (cell.t) {
        case "s":
          value = raw === undefined ? null : (shared[Number(raw)] ?? null);
          break;
        case "inlineStr":
          value = runText(inner);
          break;
        case "str":
        case "d":
          value = raw === undefined ? null : decodeXml(raw);
          break;
        case "b":
          value = raw === undefined ? null : raw.trim() === "1";
          break;
        case "e":
          value = null;
          break;
        default:
          value = raw === undefined || raw.trim() === "" ? null : Number(raw);
          if (typeof value === "number" && Number.isNaN(value)) value = decodeXml(raw ?? "");
      }
      if (typeof value === "string" && value === "") value = null;
      while (cells.length < column) cells.push(null);
      cells[column] = value;
    }
    rows.push({ row: rowNumber, cells });
  }
  return rows;
}

/** Reads the named sheets (all sheets when `only` is empty). Sheet names keep their case. */
export function readXlsx(bytes: Uint8Array, only: readonly string[] = []): Workbook {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new XlsxError("This isn't an Excel .xlsx file. Save it as .xlsx (Excel Workbook) and try again.");
  const zip = new ZipReader(bytes);
  const workbook = zip.text("xl/workbook.xml");
  const rels = zip.text("xl/_rels/workbook.xml.rels");
  const targets = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const relationship = attributes(match[1] ?? "");
    if (relationship.Id && relationship.Target) targets.set(relationship.Id, resolveTarget(relationship.Target));
  }
  const shared: string[] = [];
  if (zip.has("xl/sharedStrings.xml")) {
    for (const match of zip.text("xl/sharedStrings.xml").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)) shared.push(runText(match[1] ?? ""));
  }
  const wanted = new Set(only.map((name) => name.trim().toLowerCase()));
  const result: Workbook = new Map();
  for (const match of workbook.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const sheet = attributes(match[1] ?? "");
    const name = sheet.name ?? "";
    if (wanted.size > 0 && !wanted.has(name.trim().toLowerCase())) continue;
    const target = sheet.id ? targets.get(sheet.id) : undefined;
    if (!target || !zip.has(target)) continue;
    result.set(name, parseSheet(zip.text(target), shared));
  }
  return result;
}

// ─── Writer (templates and small exports) ──────────────────────────────────

function escapeXml(text: string): string {
  return text.replace(/[<>&"]/g, (character) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[character] ?? character).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
}

function columnLetters(index: number): string {
  let letters = "";
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) letters = String.fromCharCode(65 + ((value - 1) % 26)) + letters;
  return letters;
}

export type SheetInput = { name: string; rows: CellValue[][]; /** Bold first row. */ header?: boolean };

/** Writes a workbook with inline strings (opens in Excel, Numbers, LibreOffice and Google Sheets). */
export function writeXlsx(sheets: readonly SheetInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const sheetXml = sheets.map((sheet) => {
    const rows = sheet.rows
      .map((cells, rowIndex) => {
        const style = sheet.header && rowIndex === 0 ? ' s="1"' : "";
        const xmlCells = cells
          .map((value, columnIndex) => {
            const reference = `${columnLetters(columnIndex)}${rowIndex + 1}`;
            if (value === null || value === "") return "";
            if (typeof value === "number") return `<c r="${reference}"${style}><v>${value}</v></c>`;
            if (typeof value === "boolean") return `<c r="${reference}"${style} t="b"><v>${value ? 1 : 0}</v></c>`;
            return `<c r="${reference}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
          })
          .join("");
        return `<row r="${rowIndex + 1}">${xmlCells}</row>`;
      })
      .join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  });
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets
    .map((sheet, index) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
    .join("")}</sheets></workbook>`;
  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
    .map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`)
    .join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
    .map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    .join("")}</Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  return createZip([
    { name: "[Content_Types].xml", data: encoder.encode(contentTypes) },
    { name: "_rels/.rels", data: encoder.encode(rootRels) },
    { name: "xl/workbook.xml", data: encoder.encode(workbook) },
    { name: "xl/_rels/workbook.xml.rels", data: encoder.encode(workbookRels) },
    { name: "xl/styles.xml", data: encoder.encode(styles) },
    ...sheetXml.map((xml, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, data: encoder.encode(xml) })),
  ]);
}

export const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
