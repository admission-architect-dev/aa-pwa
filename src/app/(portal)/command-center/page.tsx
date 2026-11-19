import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Command center",
  description: "Every task, deadline and next step in one place.",
};

export default function CommandCenterPage() {
  return (
    <>
      <PageHeader
        title="Command center"
        description="Every task, deadline and next step in one place."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
