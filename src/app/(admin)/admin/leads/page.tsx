import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Leads",
  description: "Enquiries captured from the website and their follow-up status.",
};

export default function AdminLeadsPage() {
  return (
    <>
      <PageHeader
        title="Leads"
        description="Enquiries captured from the website and their follow-up status."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
