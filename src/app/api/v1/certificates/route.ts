import { downloadCertificateDefinition } from "@/features/internships/server/certificates";
import { defineRoute } from "@/lib/access/define-route";

/** VINT-07: the stored certificate PDF, for its owner or a programme manager. */
export const GET = defineRoute({
  ...downloadCertificateDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: { ...headers, "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file.filename}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    }),
});
