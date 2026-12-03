import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ApplicationList } from "@/features/applications/components/application-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Applications", description: "Every university you're applying to, its deadline and the documents it still needs." };

async function Content() {
  const user = await requireUser();
  return <ApplicationList user={user} studentId={user.id} detailBasePath="/command-center" showCalendar={true} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Applications" description="Every university you're applying to, its deadline and the documents it still needs." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
