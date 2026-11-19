import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Submissions",
  description: "Work submitted by students in your programmes.",
};

export default function PartnerSubmissionsPage() {
  return (
    <>
      <PageHeader
        title="Submissions"
        description="Work submitted by students in your programmes."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
