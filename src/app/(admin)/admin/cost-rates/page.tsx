import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { RateTableEditor } from "@/features/cost/components/rate-table-editor";
import { getCostEditor } from "@/features/cost/server/cost-admin";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = {
  title: "Cost rates",
  description: "Monthly UK living-cost rates for the public calculator.",
  robots: { index: false, follow: false },
};

async function Editor() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.permissions.has("cost-rates:manage")) notFound();
  const initial = await getCostEditor(getServerDeps().clock.now());
  return (
    <>
      <p className="mt-4 text-sm text-ink-muted">
        {initial.liveVersion ? `Live now: version ${initial.liveVersion}.` : "No rates are live yet, so the public calculator shows “coming soon”."}
        {initial.scheduledVersion ? ` Version ${initial.scheduledVersion} goes live on ${initial.scheduledDate}.` : ""}
        {initial.hasDraft ? " You have an unpublished draft." : ""}
      </p>
      <RateTableEditor initial={initial} />
    </>
  );
}

export default function CostRatesPage() {
  return (
    <>
      <PageHeader title="Cost rates" description="Monthly UK living-cost rates for the public calculator. Tuition isn't included." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading rates…</p>}>
        <Editor />
      </Suspense>
    </>
  );
}
