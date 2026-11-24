import { bookingIcsDefinition } from "@/features/bookings/server/booking-queries";
import { defineRoute } from "@/lib/access/define-route";

/** BOOK-05: calendar file for a confirmed booking, participants only. */
export const GET = defineRoute({
  ...bookingIcsDefinition,
  source: "query",
  toResponse: (file, headers) =>
    new Response(file.text, {
      headers: { ...headers, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="session.ics"', "X-Content-Type-Options": "nosniff" },
    }),
});
