import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { AdminHome, AdminUserSearch } from "@/features/dashboards/components/dashboard-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Admin dashboard", description: "What needs attention today." };

async function Content() {
  const user = await requirePermission("user:read");
  return <AdminHome user={user} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Admin dashboard" description="What needs attention today." actions={<AdminUserSearch />} />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
