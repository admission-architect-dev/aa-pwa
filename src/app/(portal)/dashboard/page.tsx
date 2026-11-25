import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ParentHome, StudentHome } from "@/features/dashboards/components/dashboard-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Dashboard", description: "Your next steps, deadlines and progress." };

async function Content() {
  const user = await requireUser();
  return user.role === "parent" ? <ParentHome user={user} /> : <StudentHome user={user} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Dashboard" description="Your next steps, deadlines and progress." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
