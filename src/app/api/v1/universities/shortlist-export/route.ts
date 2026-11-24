import { exportShortlistDefinition } from "@/features/university-finder/server/universities";
import { defineRoute } from "@/lib/access/define-route";

/** UNI-04: the shortlist as a server-generated file (?format=csv|pdf&studentId=). */
export const GET = defineRoute({
  ...exportShortlistDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(typeof file.body === "string" ? file.body : Buffer.from(file.body), {
      headers: { ...headers, "Content-Type": file.contentType, "Content-Disposition": `attachment; filename="${file.filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    }),
});
