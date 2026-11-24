import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";

// Not in the menu or sitemap until certificate checks exist (internships are after Phase 0).
export const metadata: Metadata = {
  title: "Verify a certificate",
  description: "Check that an Admission Architect certificate is genuine.",
  robots: { index: false, follow: true },
};

export default function VerifyPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="Verify a certificate" description="Check that an Admission Architect certificate is genuine." />
      <EmptyState
        title="Online checks aren't available yet"
        description="To confirm a certificate now, contact our team with its certificate ID."
        action={
          <Link href="/contact" className="font-semibold text-brand-strong">
            Contact us
          </Link>
        }
      />
    </div>
  );
}
