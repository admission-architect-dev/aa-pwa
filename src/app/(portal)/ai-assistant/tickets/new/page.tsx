import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { NewTicket } from "@/features/support/components/support-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Ask a counsellor", description: "A person from our team will reply." };

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const query = await searchParams;
  void user;
  const conversation = typeof query.conversation === "string" && /^[0-9a-f-]{36}$/.test(query.conversation) ? query.conversation : null;
  return <NewTicket conversationId={conversation} />;
}

export default function Page(props: PageProps<"/ai-assistant/tickets/new">) {
  return (
    <>
      <PageHeader title="Ask a counsellor" description="A person from our team will reply." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
