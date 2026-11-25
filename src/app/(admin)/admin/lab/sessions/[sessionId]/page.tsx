import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { SessionView } from "@/features/lab/components/lab-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Live session", description: "The shared code lab." };

async function Content({ params }: { params: Promise<{ sessionId: string }> }) {
  const user = await requirePermission("internship:manage");
  const { sessionId } = await params;
  return <SessionView user={user} sessionId={sessionId} />;
}

export default function Page(props: PageProps<"/admin/lab/sessions/[sessionId]">) {
  return (
    <>
      <PageHeader title="Live session" description="The shared code lab." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
