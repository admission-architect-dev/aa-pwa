import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Programmes",
  description: "Programmes you offer through Admission Architect.",
};

export default function PartnerProgrammesPage() {
  return (
    <>
      <PageHeader
        title="Programmes"
        description="Programmes you offer through Admission Architect."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
