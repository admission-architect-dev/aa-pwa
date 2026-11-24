import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { CancelBookingButton, RateForm, RefundInsteadButton, RescheduleForm } from "@/features/bookings/components/booking-forms";
import { BookingStatusBadge, formatSlot } from "@/features/bookings/components/booking-labels";
import { getAvailableSlots } from "@/features/bookings/server/booking-flow";
import { getBookingDetail, viewerTimeZone } from "@/features/bookings/server/booking-queries";
import { listSessionTypes } from "@/features/bookings/server/mentors";
import { getSettings } from "@/features/settings/server/settings";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

export const metadata: Metadata = { title: "Session", description: "Your session details." };

async function Detail({ params }: { params: Promise<{ bookingId: string }> }) {
  const user = await requireUser();
  const { bookingId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(bookingId)) notFound();
  const booking = await getBookingDetail(user, bookingId);
  if (!booking || !booking.isStudentSide) notFound();
  const now = getServerDeps().clock.now();
  const [timeZone, settings] = await Promise.all([viewerTimeZone(user.id), getSettings()]);
  const hoursAhead = (Date.parse(booking.startAt) - now.getTime()) / HOUR_MS;
  const inPolicy = hoursAhead >= settings["booking.freeCancelHours"];
  const canMove = booking.status === "confirmed" && inPolicy && booking.reschedules < settings["booking.maxReschedules"];
  let moveOptions: { value: string; label: string }[] = [];
  if (canMove) {
    const type = (await listSessionTypes({ includeInactive: true })).find((candidate) => candidate._id === booking.sessionTypeId);
    if (type) {
      const slots = await getAvailableSlots(booking.mentorId, type, now, new Date(now.getTime() + 14 * DAY_MS), now, booking.id);
      moveOptions = slots.slice(0, 60).map((slot) => ({ value: slot.start.toISOString(), label: formatSlot(slot.start.toISOString(), timeZone) }));
    }
  }
  const warning = booking.status !== "confirmed"
    ? "Your hold on this time will end."
    : inPolicy
      ? booking.paidWith === "credit" ? "Your session credit will come back to you." : booking.paidWith === "order" ? "You'll get a full refund." : "The mentor will be told."
      : `It's less than ${settings["booking.freeCancelHours"]} hours before the start, so there's no refund.`;
  return (
    <>
      <PageHeader title={booking.sessionName} description={`With ${booking.mentorName}, ${formatSlot(booking.startAt, timeZone)} (${timeZone})`} actions={<BookingStatusBadge status={booking.status} />} />
      {booking.meetingUrl ? (
        <div className="mt-6 flex flex-wrap gap-3">
          <a href={booking.meetingUrl} target="_blank" rel="noreferrer noopener" className={buttonClassName()}>Join the video call</a>
          <a href={`/api/v1/bookings/ics?id=${booking.id}`} className={buttonClassName({ variant: "secondary" })}>Add to calendar</a>
        </div>
      ) : null}
      {booking.status === "pending_payment" && booking.orderId ? <p className="mt-6"><Link href={`/payments/${booking.orderId}`}>Finish paying to confirm this session</Link></p> : null}
      {booking.status === "pending_approval" ? <p className="mt-6 text-ink-muted">Your mentor will confirm this session soon.</p> : null}
      {booking.note ? (
        <section aria-labelledby="notes" className="mt-8 max-w-prose">
          <h2 id="notes" className="text-lg font-semibold">Notes from your mentor</h2>
          <p className="mt-2 whitespace-pre-line">{booking.note.body}</p>
          {booking.note.actionItems.length > 0 ? (
            <ul className="mt-3 list-disc pl-5">{booking.note.actionItems.map((item) => <li key={item}>{item}</li>)}</ul>
          ) : null}
        </section>
      ) : null}
      {canMove ? (
        <section aria-labelledby="move" className="mt-8">
          <h2 id="move" className="mb-2 text-lg font-semibold">Move this session</h2>
          <p className="mb-3 text-sm text-ink-muted">You can move it {settings["booking.maxReschedules"] - booking.reschedules} more time(s).</p>
          <RescheduleForm bookingId={booking.id} options={moveOptions} />
        </section>
      ) : null}
      {["held", "pending_payment", "pending_approval", "confirmed"].includes(booking.status) ? (
        <section aria-labelledby="cancel" className="mt-8">
          <h2 id="cancel" className="mb-2 text-lg font-semibold">Cancel</h2>
          <CancelBookingButton bookingId={booking.id} warning={warning} />
        </section>
      ) : null}
      {booking.status === "cancelled" && (booking.cancelledBy === "mentor" || booking.cancelledBy === "admin") && booking.paidWith === "order" ? (
        <section aria-labelledby="mentor-cancelled" className="mt-8">
          <h2 id="mentor-cancelled" className="mb-2 text-lg font-semibold">Your mentor cancelled</h2>
          <p className="mb-3">We&apos;ve given you a session credit so you can book another time. If you&apos;d rather have your money back, you can choose that instead.</p>
          <RefundInsteadButton bookingId={booking.id} />
        </section>
      ) : null}
      {booking.status === "completed" && booking.rating === null ? (
        <section aria-labelledby="rate" className="mt-8">
          <h2 id="rate" className="mb-2 text-lg font-semibold">Rate this session</h2>
          <RateForm bookingId={booking.id} />
        </section>
      ) : null}
      <p className="mt-8"><Link href="/mentorship">Back to mentorship</Link></p>
    </>
  );
}

export default function BookingPage(props: PageProps<"/mentorship/[bookingId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <Detail params={props.params} />
    </Suspense>
  );
}
