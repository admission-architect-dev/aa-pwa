import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ApplicationList } from "@/features/applications/components/application-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Command center", description: "Your applications, deadlines and documents in one place." };

async function Content() {
  const user = await requireUser();
  return <ApplicationList user={user} studentId={user.id} detailBasePath="/command-center" showCalendar={true} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Command center" description="Your applications, deadlines and documents in one place." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
