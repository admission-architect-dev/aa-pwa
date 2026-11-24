import type { Metadata } from "next";
import { Suspense } from "react";

import { StaffBookingDetail } from "@/features/bookings/components/staff-booking-detail";

export const metadata: Metadata = { title: "Session", description: "Session details, outcome and notes." };

export default function MentorBookingDetailPage(props: PageProps<"/mentor/bookings/[bookingId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <StaffBookingDetail params={props.params} backHref="/mentor/bookings" />
    </Suspense>
  );
}
