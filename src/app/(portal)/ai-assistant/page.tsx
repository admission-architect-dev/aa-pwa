import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "AI assistant",
  description: "Ask questions about admissions, tests and your applications.",
};

export default function AiAssistantPage() {
  return (
    <>
      <PageHeader
        title="AI assistant"
        description="Ask questions about admissions, tests and your applications."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
