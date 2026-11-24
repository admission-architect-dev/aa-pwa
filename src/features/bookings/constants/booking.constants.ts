/** BOOK-03 state machine. */
export const BOOKING_STATUSES = ["held", "pending_payment", "pending_approval", "confirmed", "completed", "no_show", "cancelled", "refunded"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Statuses that occupy the mentor's time (their slot locks are kept). */
export const ACTIVE_BOOKING_STATUSES: readonly BookingStatus[] = ["held", "pending_payment", "pending_approval", "confirmed"];

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  held: "Held",
  pending_payment: "Waiting for payment",
  pending_approval: "Waiting for the mentor",
  confirmed: "Confirmed",
  completed: "Completed",
  no_show: "Missed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

export const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** BOOK-07: notes can be edited in place for this long; after that an edit is a new version. */
export const NOTE_EDIT_DAYS = 7;
export const NOTE_MAX_CHARS = 10_000;

/** Reminder times before the start (BOOK-06). */
export const REMINDER_OFFSETS_HOURS = [24, 1] as const;
