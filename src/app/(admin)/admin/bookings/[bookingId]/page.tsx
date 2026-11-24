import type { Metadata } from "next";
import { Suspense } from "react";

import { StaffBookingDetail } from "@/features/bookings/components/staff-booking-detail";

export const metadata: Metadata = { title: "Booking", description: "Booking details." };

export default function AdminBookingDetailPage(props: PageProps<"/admin/bookings/[bookingId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <StaffBookingDetail params={props.params} backHref="/admin/bookings" />
    </Suspense>
  );
}
