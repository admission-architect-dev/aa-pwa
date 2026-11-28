import { downloadSubmissionFileDefinition } from "@/features/internships/server/submission-files";
import { defineRoute } from "@/lib/access/define-route";

/** VINT-05, R83: a partner opens one submitted file through a 5-minute signed link; every download logged. */
export const GET = defineRoute({
  ...downloadSubmissionFileDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: {
        ...headers,
        "Content-Type": file.mime,
        "Content-Disposition": `attachment; filename="${file.name.replace(/[^\w.-]/g, "_")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    }),
});
