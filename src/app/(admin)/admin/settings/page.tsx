import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "Settings",
  description: "Platform-wide configuration.",
};

/** Shown only to people who can use it (Super Admins, COST-01). */
async function CostRatesLink() {
  const user = await getCurrentUser();
  if (!user?.permissions.has("cost-rates:manage")) return null;
  return (
    <Link href="/admin/cost-rates" className="mt-6 block rounded-card border border-line bg-surface p-4 no-underline hover:bg-canvas">
      <span className="block font-semibold text-ink">Cost calculator rates</span>
      <span className="block text-sm text-ink-muted">Update and publish monthly UK living costs.</span>
    </Link>
  );
}

export default function AdminSettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Platform-wide configuration." />
      <Suspense fallback={null}>
        <CostRatesLink />
      </Suspense>
      <EmptyState title="More settings coming soon" description="Other platform settings are planned but not built yet." />
    </>
  );
}
