import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { CatalogueList } from "@/features/university-finder/components/catalogue-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Universities", description: "The university and course list behind the finder." };

async function Content() {
  const user = await requirePermission("university:manage");
  return <CatalogueList basePath="/admin/universities" canImport={user.permissions.has("catalogue:import")} />;
}

export default function UniversitiesPage() {
  return (
    <>
      <PageHeader title="Universities" description="Every fee keeps its source page and the day it was checked." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
