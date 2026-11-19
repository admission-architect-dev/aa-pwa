import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Applicants",
  description: "Students who applied to your programmes.",
};

export default function PartnerApplicantsPage() {
  return (
    <>
      <PageHeader
        title="Applicants"
        description="Students who applied to your programmes."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
