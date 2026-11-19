import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Availability",
  description: "Set the times students can book you.",
};

export default function MentorAvailabilityPage() {
  return (
    <>
      <PageHeader
        title="Availability"
        description="Set the times students can book you."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
