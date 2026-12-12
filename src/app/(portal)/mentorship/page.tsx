import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { BookingStatusBadge, formatSlot } from "@/features/bookings/components/booking-labels";
import { listOwnBookings, viewerTimeZone } from "@/features/bookings/server/booking-queries";
import { listBookableMentors } from "@/features/bookings/server/mentors";
import { requireUser } from "@/lib/auth/require";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Mentorship sessions",
  description:
    "Book one-to-one sessions with The Admission Architect mentors, see your upcoming and past sessions, and manage your bookings, all from your student account.",
  path: "/mentorship",
  noindex: true,
});

async function MentorshipContent() {
  const user = await requireUser();
  const [bookings, mentors, timeZone] = await Promise.all([listOwnBookings(user), listBookableMentors(), viewerTimeZone(user.id)]);
  return (
    <div className="mt-8 flex flex-col gap-12">
      <section aria-labelledby="my-bookings">
        <h2 id="my-bookings" className="text-xl font-bold tracking-tight">Your sessions</h2>
        {bookings.length === 0 ? (
          <p className="mt-2 text-ink-muted">You haven&apos;t booked a session yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
            {bookings.map((booking) => (
              <li key={booking.id}>
                <Link href={`/mentorship/${booking.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
                  <span>
                    <span className="block font-semibold">{booking.sessionName} with {booking.mentorName}</span>
                    <span className="block text-sm text-ink-muted">{formatSlot(booking.startAt, timeZone)} ({timeZone})</span>
                  </span>
                  <BookingStatusBadge status={booking.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="mentors">
        <h2 id="mentors" className="text-xl font-bold tracking-tight">Book a mentor</h2>
        {mentors.length === 0 ? (
          <EmptyState title="No mentors available yet" description="Our mentors' calendars will appear here soon. A counsellor can help you in the meantime." />
        ) : (
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {mentors.map((mentor) => (
              <li key={mentor.id} className="rounded-card border border-line bg-surface p-5">
                <h3 className="text-lg font-bold">{mentor.name}</h3>
                {mentor.headline ? <p className="text-ink-muted">{mentor.headline}</p> : null}
                {mentor.destinations.length > 0 ? <p className="mt-1 text-sm text-ink-muted">Advises on: {mentor.destinations.join(", ")}</p> : null}
                <Link href={`/mentorship/mentors/${mentor.id}`} className="mt-3 inline-block font-semibold">See times</Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function MentorshipPage() {
  return (
    <>
      <PageHeader title="Mentorship" description="Book sessions with mentors and manage your bookings." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <MentorshipContent />
      </Suspense>
    </>
  );
}
