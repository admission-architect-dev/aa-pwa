import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ManagedProgrammes } from "@/features/internships/components/internship-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Internship programmes", description: "Review, publish and run programmes." };

async function Content() {
  const user = await requirePermission("internship:manage");
  return <ManagedProgrammes user={user} basePath="/admin/internships/programmes" />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Internship programmes" description="Review, publish and run programmes." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
