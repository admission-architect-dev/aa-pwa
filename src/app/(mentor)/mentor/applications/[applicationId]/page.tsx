import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ApplicationDetailView } from "@/features/applications/components/application-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Application" };

async function Content({ params }: { params: Promise<{ applicationId: string }> }) {
  const user = await requirePermission("booking:confirm");
  const { applicationId } = await params;
  return <ApplicationDetailView user={user} applicationId={applicationId} listPath="/mentor/students" listLabel="Your students" />;
}

export default function ApplicationPage(props: PageProps<"/mentor/applications/[applicationId]">) {
  return (
    <>
      <PageHeader title="Application" description="Documents, details and every status change." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
