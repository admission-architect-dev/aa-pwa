import { speakingAudioDefinition } from "@/features/speaking-ai/server/speaking";
import { defineRoute } from "@/lib/access/define-route";

/** SPEAK step 6: the student's own recording, for replay. */
export const GET = defineRoute({
  ...speakingAudioDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(Buffer.from(file.bytes), { headers: { ...headers, "Content-Type": file.contentType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } }),
});
