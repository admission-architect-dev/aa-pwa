import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Bookings",
  description: "All mentorship bookings across the platform.",
};

export default function AdminBookingsPage() {
  return (
    <>
      <PageHeader
        title="Bookings"
        description="All mentorship bookings across the platform."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
