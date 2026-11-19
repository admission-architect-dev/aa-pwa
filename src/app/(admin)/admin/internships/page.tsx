import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Internships",
  description: "Internship programmes, participants and certificates.",
};

export default function AdminInternshipsPage() {
  return (
    <>
      <PageHeader
        title="Internships"
        description="Internship programmes, participants and certificates."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
