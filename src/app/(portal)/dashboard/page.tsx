import type { Metadata } from "next";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { SampleDashboardLink } from "@/features/mock-tests/components/sample-dashboard-link";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Your admission progress at a glance.",
};

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Your admission progress at a glance."
      />
      <Suspense fallback={null}>
        <SampleDashboardLink />
      </Suspense>
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
