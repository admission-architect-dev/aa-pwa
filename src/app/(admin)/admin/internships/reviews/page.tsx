import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ReviewQueue } from "@/features/internships/components/internship-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Work waiting for review", description: "Submissions across all programmes." };

async function Content() {
  const user = await requirePermission("internship:manage");
  return <ReviewQueue user={user}  />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Work waiting for review" description="Submissions across all programmes." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
