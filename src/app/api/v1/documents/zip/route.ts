import { approvedZipDefinition } from "@/features/document-vault/server/documents";
import { defineRoute } from "@/lib/access/define-route";

/** DOC-09: a student's approved documents as one ZIP, for their counsellor or an Admin. */
export const GET = defineRoute({
  ...approvedZipDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: { ...headers, "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="approved-documents.zip"', "Cache-Control": "private, no-store" },
    }),
});
