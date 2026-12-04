import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { AssistantChat } from "@/features/knowledge-base/components/assistant-chat";
import { getSetting } from "@/features/settings/server/settings";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = {
  title: "AI assistant",
  description: "Ask questions about studying abroad and get answers from our guides, or a labelled general answer.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Chat({ searchParams }: { searchParams: SearchParams }) {
  await requireUser();
  // ?q= from the dashboard's "Ask the assistant" box: it only fills the question box.
  const { q } = await searchParams;
  return <AssistantChat signedIn saveHistory initialQuestion={typeof q === "string" ? q : null} retentionMonths={await getSetting("privacy.userChatMonths")} />;
}

export default function AiAssistantPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <>
      <PageHeader title="AI assistant" description="Answers from our study-abroad guides where we have one, otherwise a general answer that says so." />
      <nav aria-label="Assistant" className="mt-4 flex flex-wrap gap-2 text-sm">
        <Link href="/ai-assistant/history" className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 font-bold text-brand no-underline hover:border-brand">
          My chats
        </Link>
        <Link href="/ai-assistant/tickets" className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 font-bold text-brand no-underline hover:border-brand">
          Questions to counsellors
        </Link>
      </nav>
      <div className="mt-8">
        <Suspense fallback={<p className="text-ink-muted">Loading the assistant…</p>}>
          <Chat searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
