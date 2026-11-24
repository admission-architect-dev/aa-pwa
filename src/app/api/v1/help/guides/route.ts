import { downloadGuideDefinition, MAX_GUIDE_BYTES, uploadGuideDefinition } from "@/features/help/server/help";
import { defineRoute } from "@/lib/access/define-route";

/** HELP-01: download the current guide (?guideId=). */
export const GET = defineRoute({
  ...downloadGuideDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file.filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    }),
});

/** HELP-01: a Content Editor uploads a new version (body: the PDF; ?audience=&title=&version=&appVersion=&task=). */
export const POST = defineRoute({ ...uploadGuideDefinition, source: "upload", maxUploadBytes: MAX_GUIDE_BYTES });
