import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Reports",
  description: "Platform reports and exports.",
};

export default function AdminReportsPage() {
  return (
    <>
      <PageHeader
        title="Reports"
        description="Platform reports and exports."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
