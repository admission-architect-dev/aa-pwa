import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Service requests",
  description: "Incoming service requests, quotes and their progress.",
};

export default function AdminServiceRequestsPage() {
  return (
    <>
      <PageHeader
        title="Service requests"
        description="Incoming service requests, quotes and their progress."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
