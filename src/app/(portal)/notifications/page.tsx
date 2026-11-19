import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Updates on your applications, bookings and requests.",
};

export default function NotificationsPage() {
  return (
    <>
      <PageHeader
        title="Notifications"
        description="Updates on your applications, bookings and requests."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
