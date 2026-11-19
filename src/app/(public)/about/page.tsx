import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "About us",
  description: "Who we are and how Admission Architect helps students plan their admission.",
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader
        title="About us"
        description="Who we are and how Admission Architect helps students plan their admission."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </div>
  );
}
