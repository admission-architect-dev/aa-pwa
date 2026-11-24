import { calendarFeedDefinition } from "@/features/applications/server/applications";
import { defineRoute } from "@/lib/access/define-route";

/** APP-04: private calendar feed (deadlines and sessions). The token is revocable; a revoked one is 404. */
export const GET = defineRoute({
  ...calendarFeedDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(file.text, {
      headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" },
    }),
});
