import { exportLeadsDefinition } from "@/features/leads/server/lead-consent";
import { defineRoute } from "@/lib/access/define-route";

/** LEAD-04: the marketing audience as CSV (Admins only; unsubscribed people are excluded). */
export const GET = defineRoute({
  ...exportLeadsDefinition,
  source: "none",
  toResponse: ({ csv }, headers) =>
    new Response(csv, {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="marketing-audience.csv"',
        "X-Content-Type-Options": "nosniff",
      },
    }),
});
