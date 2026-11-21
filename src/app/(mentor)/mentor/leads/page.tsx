import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { LeadInbox } from "@/features/leads/components/lead-inbox";

export const metadata: Metadata = {
  title: "My leads",
  description: "Enquiries assigned to you. Reply within 24 hours.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function MentorLeadsPage({ searchParams }: PageProps) {
  return (
    <>
      <PageHeader title="My leads" description="Enquiries assigned to you. Reply within 24 hours." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading leads…</p>}>
        <LeadInbox basePath="/mentor/leads" searchParams={searchParams} />
      </Suspense>
    </>
  );
}
