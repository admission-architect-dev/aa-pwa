import type { Metadata } from "next";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = {
  title: "Verify a certificate",
  description: "Check that an Admission Architect certificate is genuine.",
};

export default function VerifyPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader
        title="Verify a certificate"
        description="Check that an Admission Architect certificate is genuine."
      />
      <EmptyState title="Coming soon" description="This page is planned but not built yet." />
    </div>
  );
}
