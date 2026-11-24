import { downloadExportDefinition } from "@/features/profiles/server/privacy";
import { defineRoute } from "@/lib/access/define-route";

/** PROF-05: the emailed download link. Owner only, token checked, 24 hours. */
export const GET = defineRoute({
  ...downloadExportDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: {
        ...headers,
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="admission-architect-data.zip"',
        "X-Content-Type-Options": "nosniff",
      },
    }),
});
