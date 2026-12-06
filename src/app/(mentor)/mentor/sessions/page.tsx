import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { BookingList } from "@/features/bookings/components/booking-list";
import { listMentorBookings, viewerTimeZone } from "@/features/bookings/server/booking-queries";
import { requirePermission } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Sessions", description: "Past sessions and their notes." };

async function Past() {
  const user = await requirePermission("booking:confirm");
  const [bookings, timeZone] = await Promise.all([listMentorBookings(user, "past", getServerDeps().clock.now()), viewerTimeZone(user.id)]);
  return <BookingList bookings={bookings} basePath="/mentor/bookings" timeZone={timeZone} viewerId={user.id} empty="Sessions you've held will appear here." />;
}

export default function MentorSessionsPage() {
  return (
    <>
      <PageHeader title="Sessions" description="Past sessions. Open one to mark it and write notes." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Past />
      </Suspense>
    </>
  );
}
