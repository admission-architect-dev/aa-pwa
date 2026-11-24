import clsx from "clsx";

import { BOOKING_STATUS_LABELS, type BookingStatus } from "../constants/booking.constants";

const TONE: Record<BookingStatus, string> = {
  held: "bg-canvas text-ink-muted",
  pending_payment: "bg-canvas text-ink-muted",
  pending_approval: "bg-canvas text-ink-muted",
  confirmed: "bg-brand-soft text-brand-strong",
  completed: "bg-canvas text-ink",
  no_show: "bg-danger-soft text-danger",
  cancelled: "bg-canvas text-ink-muted",
  refunded: "bg-canvas text-ink-muted",
};

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return <span className={clsx("rounded-full px-2.5 py-0.5 text-sm font-semibold", TONE[status])}>{BOOKING_STATUS_LABELS[status]}</span>;
}

export function formatSlot(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
