import { exportCsvDefinition } from "@/features/admin/server/reports";
import { defineRoute } from "@/lib/access/define-route";

/** ADM-03: watermarked, audited CSV exports (?kind=users|leads|orders). */
export const GET = defineRoute({
  ...exportCsvDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(file.csv, { headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.filename}"`, "Cache-Control": "private, no-store" } }),
});
