import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Sessions",
  description: "Past and upcoming sessions with notes.",
};

export default function MentorSessionsPage() {
  return (
    <>
      <PageHeader
        title="Sessions"
        description="Past and upcoming sessions with notes."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
