import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ChatHistory } from "@/features/support/components/support-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "My chats", description: "Your saved assistant chats. Only you can see them unless you share one." };

async function Content() {
  const user = await requireUser();
  return <ChatHistory user={user} />;
}

export default function Page() {
  return (
    <>
      <PageHeader title="My chats" description="Your saved assistant chats. Only you can see them unless you share one." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </>
  );
}
