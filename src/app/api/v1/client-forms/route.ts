import { downloadClientFormDefinition } from "@/features/client-forms/server/client-forms";
import { defineRoute } from "@/lib/access/define-route";

/** R100: the signed client form PDF, for the student, their linked parent or document staff. */
export const GET = defineRoute({
  ...downloadClientFormDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${file.filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    }),
});
