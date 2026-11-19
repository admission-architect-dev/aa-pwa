import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "University finder",
  description: "Search, filter and shortlist universities that fit you.",
};

export default function UniversityFinderPage() {
  return (
    <>
      <PageHeader
        title="University finder"
        description="Search, filter and shortlist universities that fit you."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
