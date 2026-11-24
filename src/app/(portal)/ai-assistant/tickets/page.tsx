import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { OwnTickets } from "@/features/support/components/support-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Questions to counsellors", description: "Questions you've handed over to our team." };

async function Content() {
  const user = await requireUser();
  return <OwnTickets user={user} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Questions to counsellors" description="Questions you've handed over to our team." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
