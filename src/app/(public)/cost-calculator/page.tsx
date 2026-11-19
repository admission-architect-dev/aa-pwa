import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Cost calculator",
  description: "Estimate monthly living costs for your study plans (tuition not included).",
};

export default function CostCalculatorPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader
        title="Cost calculator"
        description="Estimate monthly living costs for your study plans (tuition not included)."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </div>
  );
}
