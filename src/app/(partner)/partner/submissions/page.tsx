import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ReviewQueue } from "@/features/internships/components/internship-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Submissions", description: "Work waiting for your review." };

async function Content() {
  const user = await requireUser(); // the partner layout limits this area to partner accounts
  return <ReviewQueue user={user}  />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Submissions" description="Work waiting for your review." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
