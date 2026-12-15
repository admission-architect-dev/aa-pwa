import { catalogueImportReportDefinition } from "@/features/university-finder/server/catalogue-import";
import { defineRoute } from "@/lib/access/define-route";

/** Catalogue import: every row problem of a preview as CSV (?importId=). */
export const GET = defineRoute({
  ...catalogueImportReportDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(typeof file.body === "string" ? file.body : Buffer.from(file.body), {
      headers: { ...headers, "Content-Type": file.contentType, "Content-Disposition": `attachment; filename="${file.filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    }),
});
