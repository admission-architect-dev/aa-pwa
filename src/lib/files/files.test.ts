import { describe, expect, it } from "vitest";

import { detectImageType, stripImageMetadata } from "./image-metadata";
import { createZip, crc32, readZip } from "./zip";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => [...new TextEncoder().encode(value)];
const contains = (haystack: Uint8Array, needle: string) => Buffer.from(haystack).includes(Buffer.from(needle));

/** A JPEG with JFIF, an EXIF segment holding "GPS-LAHORE", a comment, then scan data. */
function jpegWithGps(): Uint8Array {
  const exifPayload = [...text("Exif\0\0"), ...text("GPS-LAHORE")];
  const comment = text("secret comment");
  return bytes(
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x07, ...text("JFIF\0"),
    0xff, 0xe1, 0x00, exifPayload.length + 2, ...exifPayload,
    0xff, 0xfe, 0x00, comment.length + 2, ...comment,
    0xff, 0xda, 0x00, 0x04, 0x01, 0x02, 0x11, 0x22, 0x33,
    0xff, 0xd9,
  );
}

function pngChunk(kind: string, data: number[]): number[] {
  const length = data.length;
  return [(length >>> 24) & 0xff, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff, ...text(kind), ...data, 0, 0, 0, 0];
}

describe("PROF-01: image metadata stripping", () => {
  it("detects types from the bytes, not the name", () => {
    expect(detectImageType(jpegWithGps())).toBe("jpeg");
    expect(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("png");
    expect(detectImageType(bytes(...text("RIFF"), 0, 0, 0, 0, ...text("WEBP")))).toBe("webp");
    expect(detectImageType(bytes(...text("<svg onload=alert(1)>")))).toBeNull();
    expect(detectImageType(bytes(0x25, 0x50, 0x44, 0x46))).toBeNull();
  });

  it("acceptance: a JPEG with GPS EXIF is stored without it, image data intact", () => {
    const clean = stripImageMetadata(jpegWithGps(), "jpeg");
    expect(contains(clean, "GPS-LAHORE")).toBe(false);
    expect(contains(clean, "Exif")).toBe(false);
    expect(contains(clean, "secret comment")).toBe(false);
    expect(contains(clean, "JFIF")).toBe(true);
    expect(Buffer.from(clean).subarray(-7)).toEqual(Buffer.from([0x01, 0x02, 0x11, 0x22, 0x33, 0xff, 0xd9]));
  });

  it("removes EXIF and text chunks from PNG", () => {
    const png = bytes(
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ...pngChunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
      ...pngChunk("eXIf", text("GPS-LAHORE")),
      ...pngChunk("tEXt", text("Author\0Someone")),
      ...pngChunk("IDAT", [1, 2, 3]),
      ...pngChunk("IEND", []),
    );
    const clean = stripImageMetadata(png, "png");
    expect(contains(clean, "GPS-LAHORE")).toBe(false);
    expect(contains(clean, "Someone")).toBe(false);
    expect(contains(clean, "IDAT")).toBe(true);
  });

  it("removes EXIF from WebP and keeps the RIFF size right", () => {
    const vp8x = [...text("VP8X"), 10, 0, 0, 0, 0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const exif = [...text("EXIF"), 10, 0, 0, 0, ...text("GPS-LAHORE")];
    const vp8 = [...text("VP8 "), 4, 0, 0, 0, 1, 2, 3, 4];
    const body = [...text("WEBP"), ...vp8x, ...exif, ...vp8];
    const webp = bytes(...text("RIFF"), body.length & 0xff, (body.length >> 8) & 0xff, 0, 0, ...body);
    const clean = stripImageMetadata(webp, "webp");
    expect(contains(clean, "GPS-LAHORE")).toBe(false);
    const size = clean[4]! | (clean[5]! << 8);
    expect(size).toBe(clean.length - 8);
    expect(clean[20]! & 0x08).toBe(0);
  });
});

describe("PROF-05: ZIP writer", () => {
  it("round-trips entries with correct CRCs", () => {
    const entries = [
      { name: "account.json", data: new TextEncoder().encode('{"a":1}') },
      { name: "files/photo-1.jpg", data: bytes(1, 2, 3) },
    ];
    const zip = createZip(entries);
    expect(readZip(zip).map((entry) => entry.name)).toEqual(["account.json", "files/photo-1.jpg"]);
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("refuses unsafe names", () => {
    expect(() => createZip([{ name: "../evil", data: bytes(1) }])).toThrow(/Unsafe/);
  });
});
