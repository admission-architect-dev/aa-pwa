import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Question bank",
  description: "Questions used in mock tests and speaking practice.",
};

export default function AdminQuestionBankPage() {
  return (
    <>
      <PageHeader
        title="Question bank"
        description="Questions used in mock tests and speaking practice."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
