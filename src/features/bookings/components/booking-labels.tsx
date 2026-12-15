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

/** Video calls always show Pakistan time (design README: "Times are shown in Pakistan time"). */
export const CALL_TIME_ZONE = "Asia/Karachi";

/** "10:00" in Pakistan time. */
export function formatCallTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: CALL_TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

/** "Thu 3 Dec" in Pakistan time. */
export function formatCallDay(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: CALL_TIME_ZONE, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
}

export function formatSlot(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
