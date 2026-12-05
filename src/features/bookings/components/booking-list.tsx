import Link from "next/link";

import { EmptyState } from "@/components/feedback/empty-state";

import type { BookingView } from "../server/booking-queries";
import { BookingStatusBadge, formatSlot } from "./booking-labels";

/** A list of bookings for mentors and staff, linking to each one. */
export function BookingList({ bookings, basePath, timeZone, empty, viewerId }: { bookings: BookingView[]; basePath: string; timeZone: string; empty: string; viewerId?: string }) {
  if (bookings.length === 0) return <EmptyState title="Nothing here" description={empty} />;
  return (
    <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
      {bookings.map((booking) => (
        <li key={booking.id}>
          <Link href={`${basePath}/${booking.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
            <span>
              <span className="block font-semibold">{booking.sessionName}: {booking.studentName}</span>
              <span className="block text-sm text-ink-muted">{formatSlot(booking.startAt, timeZone)}
                {/* A mentor looking at their own bookings doesn't need their own name. */}
                {booking.mentorId === viewerId ? null : ` · with ${booking.mentorName}`}
              </span>
            </span>
            <BookingStatusBadge status={booking.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
