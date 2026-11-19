import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Admin dashboard",
  description: "Platform activity and items that need attention.",
};

export default function AdminDashboardPage() {
  return (
    <>
      <PageHeader
        title="Admin dashboard"
        description="Platform activity and items that need attention."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
