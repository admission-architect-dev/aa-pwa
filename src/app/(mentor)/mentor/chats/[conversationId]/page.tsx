import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ConversationPage } from "@/features/support/components/support-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Shared chat", description: "An assistant chat a student shared with you." };

async function Content({ params }: { params: Promise<{ conversationId: string }> }) {
  const user = await requirePermission("booking:confirm");
  const { conversationId } = await params;
  return <ConversationPage user={user} conversationId={conversationId} />;
}

export default function Page(props: PageProps<"/mentor/chats/[conversationId]">) {
  return (
    <>
      <PageHeader title="Shared chat" description="An assistant chat a student shared with you." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
