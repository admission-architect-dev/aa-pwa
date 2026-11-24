import { mediaDefinition } from "@/features/mock-engine/server/attempts";
import { defineRoute } from "@/lib/access/define-route";

/** SRD 4.8 step 3: listening audio for the caller's open attempt (play-once in full mocks). */
export const GET = defineRoute({
  ...mediaDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), {
      headers: { ...headers, "Content-Type": file.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    }),
});
