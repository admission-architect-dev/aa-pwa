import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Students",
  description: "Students you are mentoring.",
};

export default function MentorStudentsPage() {
  return (
    <>
      <PageHeader
        title="Students"
        description="Students you are mentoring."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
