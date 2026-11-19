import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Payments",
  description: "Payments, refunds and invoices.",
};

export default function AdminPaymentsPage() {
  return (
    <>
      <PageHeader
        title="Payments"
        description="Payments, refunds and invoices."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
