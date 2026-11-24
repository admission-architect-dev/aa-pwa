import { getPhotoDefinition, MAX_PHOTO_BYTES, uploadPhotoDefinition } from "@/features/profiles/server/profile";
import { defineRoute } from "@/lib/access/define-route";

/** PROF-01: the signed-in person's own profile photo. */
export const GET = defineRoute({
  ...getPhotoDefinition,
  source: "none",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: { ...headers, "Content-Type": file.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    }),
});

/** Body: the image bytes. Metadata (EXIF GPS etc.) is removed before storing. */
export const POST = defineRoute({ ...uploadPhotoDefinition, source: "upload", maxUploadBytes: MAX_PHOTO_BYTES });
