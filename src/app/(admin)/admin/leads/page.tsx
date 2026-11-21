import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { LeadInbox } from "@/features/leads/components/lead-inbox";

export const metadata: Metadata = {
  title: "Leads",
  description: "Enquiries captured from the website and their follow-up status.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function AdminLeadsPage({ searchParams }: PageProps) {
  return (
    <>
      <PageHeader title="Leads" description="Enquiries captured from the website and their follow-up status." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading leads…</p>}>
        <LeadInbox basePath="/admin/leads" searchParams={searchParams} />
      </Suspense>
    </>
  );
}
