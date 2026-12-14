import { catalogueTemplateDefinition } from "@/features/university-finder/server/catalogue-import";
import { defineRoute } from "@/lib/access/define-route";

/** Catalogue import: the .xlsx template with the exact headers and one example row per sheet. */
export const GET = defineRoute({
  ...catalogueTemplateDefinition,
  source: "none",
  toResponse: (file, headers) =>
    new Response(typeof file.body === "string" ? file.body : Buffer.from(file.body), {
      headers: { ...headers, "Content-Type": file.contentType, "Content-Disposition": `attachment; filename="${file.filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    }),
});
