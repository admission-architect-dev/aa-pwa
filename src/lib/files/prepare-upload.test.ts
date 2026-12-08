import { describe, expect, it } from "vitest";

import { HOST_UPLOAD_LIMIT_BYTES, type ImageOpener, prepareUpload, uploadLimitBytes, uploadLimitText } from "./prepare-upload";

const MB = 1024 * 1024;
const fileOf = (bytes: number, type: string, name: string) => new File([new Uint8Array(bytes)], name, { type });

/** A fake decoder: each smaller size/quality gives a smaller JPEG. */
const opener =
  (sizes: number[], calls: { maxSide: number; quality: number }[] = []): ImageOpener =>
  async () => ({
    encode: async (maxSide, quality) => {
      calls.push({ maxSide, quality });
      const size = sizes[calls.length - 1];
      return size === undefined ? null : new Blob([new Uint8Array(size)], { type: "image/jpeg" });
    },
    close: () => {},
  });

describe("DOC-01, QA bug #29: phone photos are shrunk in the browser to fit the host's upload limit", () => {
  it("never sends more than the host accepts (Netlify refuses bodies over about 6 MB, sent base64)", () => {
    expect(HOST_UPLOAD_LIMIT_BYTES).toBeLessThanOrEqual(4.5 * MB);
    expect(uploadLimitBytes(25)).toBe(HOST_UPLOAD_LIMIT_BYTES);
    expect(uploadLimitBytes(2)).toBe(2 * MB);
  });

  it("QA #29: the page states the real limit, not the document type's 10 MB", () => {
    expect(uploadLimitText(10)).toBe("files up to 4 MB (we shrink bigger photos for you)");
    expect(uploadLimitText(2)).toBe("files up to 2 MB (we shrink bigger photos for you)");
    // R110: with direct uploads to R2, the document type's own limit applies.
    expect(uploadLimitText(10, true)).toBe("files up to 10 MB (we shrink bigger photos for you)");
    expect(uploadLimitBytes(10, true)).toBe(10 * 1024 * 1024);
  });

  it("sends a small file unchanged", async () => {
    const file = fileOf(1 * MB, "application/pdf", "passport.pdf");
    expect(await prepareUpload(file, 4 * MB, opener([]))).toEqual({ ok: true, body: file, name: "passport.pdf" });
  });

  it("re-encodes a large camera photo as a smaller JPEG and keeps a .jpg name", async () => {
    const calls: { maxSide: number; quality: number }[] = [];
    const result = await prepareUpload(fileOf(9 * MB, "image/jpeg", "IMG_20261128.jpeg"), 4 * MB, opener([5 * MB, 3 * MB], calls));
    expect(result).toMatchObject({ ok: true, name: "IMG_20261128.jpg" });
    expect(result.ok && result.body.size).toBe(3 * MB);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.maxSide).toBeLessThan(calls[0]!.maxSide);
  });

  it("gives a clear size message when a photo can't be made small enough, or a PDF is too big", async () => {
    const photo = await prepareUpload(fileOf(9 * MB, "image/png", "scan.png"), 4 * MB, opener([6 * MB, 5 * MB, 5 * MB, 5 * MB]));
    expect(photo).toEqual({ ok: false, message: expect.stringContaining("9 MB") });
    const pdf = await prepareUpload(fileOf(7 * MB, "application/pdf", "bank.pdf"), 4 * MB, opener([]));
    expect(pdf).toEqual({ ok: false, message: expect.stringMatching(/7 MB.*4 MB/) });
  });

  it("falls back to the size message when the browser can't read the photo (e.g. HEIC)", async () => {
    const result = await prepareUpload(fileOf(8 * MB, "image/heic", "photo.heic"), 4 * MB, async () => null);
    expect(result).toEqual({ ok: false, message: expect.stringContaining("8 MB") });
  });
});
