import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { TicketPage } from "@/features/support/components/support-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Support question", description: "Reply to the student." };

async function Content({ params }: { params: Promise<{ ticketId: string }> }) {
  const user = await requirePermission("support:manage");
  const { ticketId } = await params;
  return <TicketPage user={user} ticketId={ticketId} staffView />;
}

export default function Page(props: PageProps<"/admin/support/[ticketId]">) {
  return (
    <>
      <PageHeader title="Support question" description="Reply to the student." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
