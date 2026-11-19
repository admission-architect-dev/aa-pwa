import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Universities",
  description: "Manage the university catalogue used by the finder.",
};

export default function AdminUniversitiesPage() {
  return (
    <>
      <PageHeader
        title="Universities"
        description="Manage the university catalogue used by the finder."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
