import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { BookingList } from "@/features/bookings/components/booking-list";
import { listMentorBookings, viewerTimeZone } from "@/features/bookings/server/booking-queries";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Bookings", description: "Booking requests and confirmed sessions." };

async function Upcoming() {
  const user = await requirePermission("booking:confirm");
  const [bookings, timeZone] = await Promise.all([listMentorBookings(user, "upcoming", getServerDeps().clock.now()), viewerTimeZone(user.id)]);
  return <BookingList bookings={bookings} basePath="/mentor/bookings" timeZone={timeZone} viewerId={user.id} empty="New bookings will appear here." />;
}

export default function MentorBookingsPage() {
  return (
    <>
      <PageHeader title="Bookings" description="Booking requests and confirmed sessions." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Upcoming />
      </Suspense>
    </>
  );
}
