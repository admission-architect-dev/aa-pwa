/**
 * DOC-01: the real type of an uploaded document, from its content (magic
 * bytes), never from its name. Only the allowlist is accepted.
 */
export const DOCUMENT_FILE_TYPES = {
  pdf: { mime: "application/pdf", label: "PDF" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "Word" },
  jpg: { mime: "image/jpeg", label: "JPG" },
  png: { mime: "image/png", label: "PNG" },
  heic: { mime: "image/heic", label: "HEIC" },
} as const;
export type DocumentFileType = keyof typeof DOCUMENT_FILE_TYPES;

const ascii = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));

function contains(bytes: Uint8Array, text: string, limit = bytes.length): boolean {
  return Buffer.from(bytes.subarray(0, Math.min(limit, bytes.length))).includes(Buffer.from(text, "latin1"));
}

export function detectDocumentType(bytes: Uint8Array): DocumentFileType | null {
  if (bytes.length < 12) return null;
  if (ascii(bytes, 0, 5) === "%PDF-") return "pdf";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG") return "png";
  if (ascii(bytes, 4, 4) === "ftyp" && ["heic", "heix", "hevc", "mif1", "msf1"].includes(ascii(bytes, 8, 4))) return "heic";
  // DOCX is a ZIP whose parts include word/document.xml.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04 && contains(bytes, "word/")) return "docx";
  return null;
}

/** The EICAR anti-virus test string (DOC-02 acceptance test). */
const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export type ScanResult = { clean: boolean; reason: string | null };

/**
 * DOC-02 built-in scanner: blocks the EICAR test file, embedded programs
 * (Windows/Linux/Mac executables), active content in PDFs (JavaScript,
 * launch actions, embedded files) and Word macros. A real anti-virus service
 * plugs in behind `scanDocument` (see R77).
 */
export function scanDocument(bytes: Uint8Array, type: DocumentFileType | null): ScanResult {
  if (contains(bytes, EICAR)) return { clean: false, reason: "EICAR test signature" };
  const head = ascii(bytes, 0, 4);
  if (head.startsWith("MZ") || head === "\x7fELF" || head === "\xcf\xfa\xed\xfe") return { clean: false, reason: "Executable file" };
  if (type === "pdf" && ["/JavaScript", "/JS ", "/JS(", "/Launch", "/EmbeddedFile"].some((marker) => contains(bytes, marker))) {
    return { clean: false, reason: "Active content in PDF" };
  }
  if (type === "docx" && contains(bytes, "vbaProject.bin")) return { clean: false, reason: "Macros in Word file" };
  return { clean: true, reason: null };
}

/** DOC-09: letters (any script), numbers, spaces and hyphens; at most 120 characters. */
export function documentFileName(parts: { typeTitle: string; index: number | null; studentName: string; version: number; extension: string }): string {
  const clean = (text: string) => text.normalize("NFKC").replace(/[^\p{L}\p{N} -]+/gu, " ").replace(/\s+/g, " ").trim();
  const base = [`${clean(parts.typeTitle)}${parts.index ? ` ${parts.index}` : ""}`, clean(parts.studentName) || "Student", ...(parts.version > 1 ? [`v${parts.version}`] : [])].join(" - ");
  return `${base.slice(0, 120 - parts.extension.length - 1).trim()}.${parts.extension}`;
}
