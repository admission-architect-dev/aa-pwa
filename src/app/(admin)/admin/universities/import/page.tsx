import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { CatalogueImport } from "@/features/university-finder/components/catalogue-import";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Import catalogue", description: "Upload universities and courses from Excel." };

async function Content() {
  await requirePermission("catalogue:import");
  return <CatalogueImport backHref="/admin/universities" />;
}

export default function CatalogueImportPage() {
  return (
    <>
      <PageHeader title="Import catalogue" description="Add or update universities and courses from an Excel workbook. You see a preview first; nothing changes until you confirm." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
