import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { TicketPage } from "@/features/support/components/support-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Your question", description: "Your conversation with our team." };

async function Content({ params }: { params: Promise<{ ticketId: string }> }) {
  const user = await requireUser();
  const { ticketId } = await params;
  return <TicketPage user={user} ticketId={ticketId} staffView={false} />;
}

export default function Page(props: PageProps<"/ai-assistant/tickets/[ticketId]">) {
  return (
    <>
      <PageHeader title="Your question" description="Your conversation with our team." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
