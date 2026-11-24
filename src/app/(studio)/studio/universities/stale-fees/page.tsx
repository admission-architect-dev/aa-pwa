import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { StaleFeeList } from "@/features/university-finder/components/catalogue-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Fees to re-check" };

async function Content() {
  await requirePermission("university:manage");
  return <StaleFeeList basePath="/studio/universities" />;
}

export default function StaleFeesPage() {
  return (
    <>
      <PageHeader title="Fees to re-check" description="Fees not checked in the last 12 months. Students see a &quot;check current fee&quot; label on these." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
