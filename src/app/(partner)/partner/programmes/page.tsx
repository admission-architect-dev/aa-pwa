import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ManagedProgrammes } from "@/features/internships/components/internship-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Programmes", description: "Create programmes and send them for review." };

async function Content() {
  const user = await requireUser(); // the partner layout limits this area to partner accounts
  return <ManagedProgrammes user={user} basePath="/partner/programmes" />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="Programmes" description="Create programmes and send them for review." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
