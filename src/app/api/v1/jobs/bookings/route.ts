import { bookingsJobDefinition } from "@/features/bookings/server/booking-jobs";
import { defineRoute } from "@/lib/access/define-route";

/** BOOK-02/06: release expired holds and send reminders. Every 5 minutes with the job secret. */
export const POST = defineRoute({ ...bookingsJobDefinition, source: "none" });
