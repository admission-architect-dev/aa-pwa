import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Speaking practice",
  description: "Record answers and get AI feedback on your speaking.",
};

export default function SpeakingPage() {
  return (
    <>
      <PageHeader
        title="Speaking practice"
        description="Record answers and get AI feedback on your speaking."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
