/**
 * DOC-01, QA bug #29: uploads from a phone camera failed on staging. Phone
 * photos are often 4 to 12 MB, and Netlify's functions refuse request bodies
 * over about 6 MB; binary bodies travel base64-encoded (a third bigger), so
 * about 4.5 MB of file is the real ceiling. In the browser we shrink large
 * photos to fit, or say clearly that the file is too big. The server still
 * checks type, size and content exactly as before: this only helps honest users.
 *
 * Browser-only helpers (no server imports); the decoder is injectable for tests.
 */

const MB = 1024 * 1024;

/** The most one upload request may carry on the current host. */
export const HOST_UPLOAD_LIMIT_BYTES = 4 * MB;

/** The smaller of a document type's own limit and what the host accepts; direct uploads to storage skip the host's limit (R110). */
export function uploadLimitBytes(typeMaxMb: number, direct = false): number {
  return direct ? typeMaxMb * MB : Math.min(typeMaxMb * MB, HOST_UPLOAD_LIMIT_BYTES);
}

/**
 * QA #29 (2 Dec): the page promised "up to 10 MB", but one request on the host
 * carries about 4.5 MB. Photos are shrunk to fit, so say what really applies.
 */
export function uploadLimitText(typeMaxMb: number, direct = false): string {
  const limitMb = Math.round((uploadLimitBytes(typeMaxMb, direct) / MB) * 10) / 10;
  return `files up to ${limitMb} MB (we shrink bigger photos for you)`;
}

export type OpenedImage = { encode: (maxSide: number, quality: number) => Promise<Blob | null>; close: () => void };
export type ImageOpener = (file: Blob) => Promise<OpenedImage | null>;

export type PreparedUpload = { ok: true; body: Blob; name: string } | { ok: false; message: string };

/** Types the browser can decode and we may re-encode as JPEG. */
const SHRINKABLE = new Set(["image/jpeg", "image/png", "image/webp"]);

/** Longest side and JPEG quality, tried in order until the photo fits. Documents stay readable at 1600px. */
const STEPS: [maxSide: number, quality: number][] = [
  [2560, 0.85],
  [2048, 0.8],
  [1600, 0.75],
  [1280, 0.7],
];

const megabytes = (bytes: number) => `${Math.round((bytes / MB) * 10) / 10} MB`;

function tooBig(size: number, limit: number): PreparedUpload {
  return { ok: false, message: `This file is ${megabytes(size)}. The most you can upload here is ${megabytes(limit)}. Try a PDF scan, or a photo at a lower resolution.` };
}

export async function prepareUpload(file: File, limitBytes: number, open: ImageOpener = openWithCanvas): Promise<PreparedUpload> {
  if (file.size <= limitBytes) return { ok: true, body: file, name: file.name };
  if (!SHRINKABLE.has(file.type)) return tooBig(file.size, limitBytes);
  const image = await open(file).catch(() => null);
  if (!image) return tooBig(file.size, limitBytes);
  try {
    for (const [maxSide, quality] of STEPS) {
      const blob = await image.encode(maxSide, quality);
      if (blob && blob.size <= limitBytes) return { ok: true, body: blob, name: `${file.name.replace(/\.[^./\\]*$/, "") || "photo"}.jpg` };
    }
  } finally {
    image.close();
  }
  return tooBig(file.size, limitBytes);
}

/** Decodes once (the browser applies the photo's rotation), then draws to a canvas at each size. Drops EXIF, location included. */
const openWithCanvas: ImageOpener = async (file) => {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  return {
    encode: async (maxSide, quality) => {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return null;
      // JPEG has no transparency: put PNG scans on white rather than black.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    },
    close: () => bitmap.close(),
  };
};

/** The message for a response the host refused for size before our code ran. */
export const HOST_TOO_LARGE_MESSAGE = `This file is too big to upload. The most you can upload is ${megabytes(HOST_UPLOAD_LIMIT_BYTES)}.`;
