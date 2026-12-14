import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { CatalogueVisibility } from "@/features/university-finder/components/catalogue-visibility";
import { countriesWithCourses } from "@/features/university-finder/server/catalogue-visibility";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Show to students", description: "Show or hide every course of a country at once." };

async function Content() {
  await requirePermission("catalogue:import");
  return <CatalogueVisibility countries={await countriesWithCourses()} backHref="/admin/universities" />;
}

export default function CatalogueVisibilityPage() {
  return (
    <>
      <PageHeader title="Show to students" description="Show or hide every course of a country (and level) at once. You see how many courses change before you confirm." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
