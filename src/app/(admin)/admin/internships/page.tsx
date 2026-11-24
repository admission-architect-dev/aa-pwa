import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { AdminInternships } from "@/features/internships/components/internship-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Internships", description: "Partners, reports, messages with minors and certificates." };

async function Content() {
  const user = await requirePermission("internship:manage");
  return <AdminInternships user={user}  />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Internships" description="Partners, reports, messages with minors and certificates." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
