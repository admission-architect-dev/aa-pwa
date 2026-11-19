import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Services",
  description: "Request expert help with your application.",
};

export default function ServicesPage() {
  return (
    <>
      <PageHeader
        title="Services"
        description="Request expert help with your application."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </>
  );
}
