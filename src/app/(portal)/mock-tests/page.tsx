import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Mock tests",
  description: "Practise under real test conditions and review your results.",
};

export default function MockTestsPage() {
  return (
    <>
      <PageHeader
        title="Mock tests"
        description="Practise under real test conditions and review your results."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
