import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Mentorship",
  description: "Book sessions with mentors and manage your bookings.",
};

export default function MentorshipPage() {
  return (
    <>
      <PageHeader
        title="Mentorship"
        description="Book sessions with mentors and manage your bookings."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
