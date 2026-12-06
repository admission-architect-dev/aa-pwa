import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

import { getBookingDetail, viewerTimeZone } from "../server/booking-queries";
import { MentorBookingActions, NoteForm } from "./booking-forms";
import { BookingStatusBadge, formatSlot } from "./booking-labels";

/** One booking for its mentor or booking staff: link, outcome, cancellation and notes (BOOK-05/07). */
export async function StaffBookingDetail({ params, backHref }: { params: Promise<{ bookingId: string }>; backHref: string }) {
  const user = await requirePermission("booking:confirm");
  const { bookingId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(bookingId)) notFound();
  const booking = await getBookingDetail(user, bookingId);
  if (!booking) notFound();
  const timeZone = await viewerTimeZone(user.id);
  const started = Date.parse(booking.startAt) <= getServerDeps().clock.now().getTime();
  return (
    <>
      <PageHeader title={`${booking.sessionName}: ${booking.studentName}`} description={`With ${booking.mentorName}, ${formatSlot(booking.startAt, timeZone)} (${timeZone})`} actions={<BookingStatusBadge status={booking.status} />} />
      {booking.meetingUrl ? (
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={booking.meetingUrl} target="_blank" rel="noreferrer noopener" className={buttonClassName()}>Join the video call</a>
          <a href={`/api/v1/bookings/ics?id=${booking.id}`} className={buttonClassName({ variant: "secondary" })}>Add to calendar</a>
        </div>
      ) : null}
      <section aria-labelledby="actions" className="mt-8">
        <h2 id="actions" className="sr-only">Actions</h2>
        <MentorBookingActions bookingId={booking.id} status={booking.status} isFree={booking.paidWith === "free"} canMarkOutcome={started && booking.isMentor} />
      </section>
      {booking.isMentor && ["confirmed", "completed", "no_show"].includes(booking.status) ? (
        <section aria-labelledby="notes" className="mt-10 max-w-2xl">
          <h2 id="notes" className="mb-3 text-lg font-semibold">Notes and action items</h2>
          {booking.note ? <p className="mb-3 text-sm text-ink-muted">Version {booking.note.version}. Edits within 7 days change it; later edits start a new version.</p> : null}
          <NoteForm bookingId={booking.id} initial={booking.note} />
        </section>
      ) : null}
      <p className="mt-8"><Link href={backHref} className="inline-flex min-h-11 items-center text-sm font-bold text-link underline-offset-2 hover:underline">Back to bookings</Link></p>
    </>
  );
}
