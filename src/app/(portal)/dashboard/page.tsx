import type { Metadata } from "next";
import { Suspense } from "react";

import { DashboardGreeting, ParentHome, StudentHome } from "@/features/dashboards/components/dashboard-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Dashboard", description: "Your next steps, deadlines and progress." };

async function Content() {
  const user = await requireUser();
  return (
    <>
      <DashboardGreeting user={user} />
      {user.role === "parent" ? <ParentHome user={user} /> : <StudentHome user={user} />}
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
      <Content />
    </Suspense>
  );
}
