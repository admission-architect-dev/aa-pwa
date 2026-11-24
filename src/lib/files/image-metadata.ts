/**
 * PROF-01: uploaded photos lose their metadata (EXIF GPS location, camera
 * serials, XMP, IPTC, comments) before they are stored. Pure byte surgery, so
 * no image library is needed: image data and colour profiles are kept as they are.
 */
export type ImageType = "jpeg" | "png" | "webp";

export const IMAGE_MIME: Record<ImageType, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** The real type from the first bytes, never from the file name or the browser's claim. */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((value, index) => bytes[index] === value)) return "png";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "webp";
  return null;
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

export class InvalidImageError extends Error {}

export function stripImageMetadata(bytes: Uint8Array, type: ImageType): Uint8Array {
  if (type === "jpeg") return stripJpeg(bytes);
  if (type === "png") return stripPng(bytes);
  return stripWebp(bytes);
}

// JPEG: keep APP0 (JFIF), APP2 (ICC colour profile) and APP14 (Adobe colour
// transform); drop every other APPn segment (EXIF/XMP is APP1, IPTC is APP13)
// and comments. Everything from the start of scan onwards is image data.
const JPEG_KEEP_APP = new Set([0xe0, 0xe2, 0xee]);

function stripJpeg(bytes: Uint8Array): Uint8Array {
  const out: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) throw new InvalidImageError("Broken JPEG");
    const marker = bytes[offset + 1];
    if (marker === undefined) throw new InvalidImageError("Broken JPEG");
    // Fill bytes and markers without a length.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(bytes.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }
    if (marker === 0xd9) {
      out.push(bytes.subarray(offset, offset + 2));
      break;
    }
    const high = bytes[offset + 2];
    const low = bytes[offset + 3];
    if (high === undefined || low === undefined) throw new InvalidImageError("Broken JPEG");
    const length = (high << 8) | low;
    const end = offset + 2 + length;
    if (length < 2 || end > bytes.length) throw new InvalidImageError("Broken JPEG");
    if (marker === 0xda) {
      out.push(bytes.subarray(offset));
      break;
    }
    const isApp = marker >= 0xe0 && marker <= 0xef;
    const drop = (isApp && !JPEG_KEEP_APP.has(marker)) || marker === 0xfe;
    if (!drop) out.push(bytes.subarray(offset, end));
    offset = end;
  }
  return concat(out);
}

// PNG: drop text, EXIF and timestamp chunks.
const PNG_DROP = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

function stripPng(bytes: Uint8Array): Uint8Array {
  const out: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const kind = ascii(bytes, offset + 4, 4);
    const end = offset + 12 + length;
    if (end > bytes.length) throw new InvalidImageError("Broken PNG");
    if (!PNG_DROP.has(kind)) out.push(bytes.subarray(offset, end));
    offset = end;
    if (kind === "IEND") break;
  }
  return concat(out);
}

// WebP: drop the EXIF and XMP chunks, clear their flags in VP8X and fix the RIFF size.
function stripWebp(bytes: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const kind = ascii(bytes, offset, 4);
    const size = readUint32LE(bytes, offset + 4);
    const end = offset + 8 + size + (size % 2);
    if (offset + 8 + size > bytes.length) throw new InvalidImageError("Broken WebP");
    if (kind !== "EXIF" && kind !== "XMP ") {
      const chunk = bytes.slice(offset, Math.min(end, bytes.length));
      if (kind === "VP8X" && chunk.length > 8) chunk[8] = (chunk[8] ?? 0) & ~(0x08 | 0x04);
      chunks.push(chunk);
    }
    offset = end;
  }
  const body = concat(chunks);
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 4), 0);
  writeUint32LE(header, 4, body.length + 4);
  header.set(bytes.subarray(8, 12), 8);
  return concat([header, body]);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] ?? 0) << 24) >>> 0) + ((bytes[offset + 1] ?? 0) << 16) + ((bytes[offset + 2] ?? 0) << 8) + (bytes[offset + 3] ?? 0);
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) + ((bytes[offset + 1] ?? 0) << 8) + ((bytes[offset + 2] ?? 0) << 16) + (((bytes[offset + 3] ?? 0) << 24) >>> 0);
}

function writeUint32LE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = value & 0xff;
  target[offset + 1] = (value >>> 8) & 0xff;
  target[offset + 2] = (value >>> 16) & 0xff;
  target[offset + 3] = (value >>> 24) & 0xff;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
