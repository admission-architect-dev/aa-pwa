import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Insights",
  description: "News and analysis on admissions and study destinations.",
};

export default function InsightsPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader
        title="Insights"
        description="News and analysis on admissions and study destinations."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </div>
  );
}
