import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Internships",
  description: "Join internship programmes, submit tasks and earn certificates.",
};

export default function InternshipsPage() {
  return (
    <>
      <PageHeader
        title="Internships"
        description="Join internship programmes, submit tasks and earn certificates."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
