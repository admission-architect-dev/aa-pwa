import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { CounsellorHome } from "@/features/dashboards/components/dashboard-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Mentor dashboard", description: "Your students, new enquiries, today's sessions and what needs you." };

async function Content() {
  const user = await requirePermission("booking:confirm");
  return <CounsellorHome user={user} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Mentor dashboard" description="Your students, new enquiries, today's sessions and what needs you." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
