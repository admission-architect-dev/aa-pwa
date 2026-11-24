import { downloadDocumentDefinition } from "@/features/document-vault/server/documents";
import { defineRoute } from "@/lib/access/define-route";

/** DOC-03: 5-minute signed link, same person, permission checked again, every download logged. */
export const GET = defineRoute({
  ...downloadDocumentDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: {
        ...headers,
        "Content-Type": file.mime,
        "Content-Disposition": `attachment; filename="${file.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    }),
});
