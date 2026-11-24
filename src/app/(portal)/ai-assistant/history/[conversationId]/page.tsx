import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ConversationPage } from "@/features/support/components/support-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Chat", description: "A saved assistant chat." };

async function Content({ params }: { params: Promise<{ conversationId: string }> }) {
  const user = await requireUser();
  const { conversationId } = await params;
  return <ConversationPage user={user} conversationId={conversationId} />;
}

export default function Page(props: PageProps<"/ai-assistant/history/[conversationId]">) {
  return (
    <>
      <PageHeader title="Chat" description="A saved assistant chat." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
