import type { Metadata } from "next";
import { Suspense } from "react";

import { LeadDetailView } from "@/features/leads/components/lead-detail";

export const metadata: Metadata = {
  title: "Lead",
  robots: { index: false, follow: false },
};

export default function MentorLeadPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p className="text-ink-muted">Loading lead…</p>}>
      <LeadDetailView basePath="/mentor/leads" params={params} />
    </Suspense>
  );
}
