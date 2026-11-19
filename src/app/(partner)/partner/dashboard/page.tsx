import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Partner dashboard",
  description: "Your programmes and applicant activity at a glance.",
};

export default function PartnerDashboardPage() {
  return (
    <>
      <PageHeader
        title="Partner dashboard"
        description="Your programmes and applicant activity at a glance."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
