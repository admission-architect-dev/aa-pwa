import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonClassName } from "@/components/ui/button";
import { CounsellorHome, DashboardGreeting } from "@/features/dashboards/components/dashboard-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Mentor dashboard", description: "Your students, new enquiries, today's sessions and what needs you." };

async function Content() {
  const user = await requirePermission("booking:confirm");
  return (
    <>
      <DashboardGreeting
        user={user}
        action={
          <Link href="/mentor/availability" className={buttonClassName({ variant: "secondary" })}>
            Edit availability
          </Link>
        }
      />
      <CounsellorHome user={user} />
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
