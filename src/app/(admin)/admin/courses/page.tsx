import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Courses",
  description: "Manage courses and programmes offered by universities.",
};

export default function AdminCoursesPage() {
  return (
    <>
      <PageHeader
        title="Courses"
        description="Manage courses and programmes offered by universities."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
