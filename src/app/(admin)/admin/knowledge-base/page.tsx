import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Knowledge base",
  description: "Articles that power help content and the AI assistant.",
};

export default function AdminKnowledgeBasePage() {
  return (
    <>
      <PageHeader
        title="Knowledge base"
        description="Articles that power help content and the AI assistant."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
