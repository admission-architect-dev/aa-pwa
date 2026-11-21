import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { UnsubscribePanel } from "@/features/leads/components/unsubscribe-panel";

export const metadata: Metadata = {
  title: "Unsubscribe",
  description: "Stop receiving marketing emails from Admission Architect.",
  // The URL carries a personal token: keep it out of search results and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function TokenPanel({ searchParams }: PageProps) {
  const token = (await searchParams).token;
  return <UnsubscribePanel token={typeof token === "string" ? token : null} />;
}

export default function UnsubscribePage({ searchParams }: PageProps) {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="Unsubscribe" description="Stop receiving marketing emails from Admission Architect." />
      <div className="mt-6">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
          <TokenPanel searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
