import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { ArchieMark } from "@/components/brand/archie-mark";
import { PageHeader } from "@/components/layout/page-header";
import { AssistantChat } from "@/features/knowledge-base/components/assistant-chat";
import { findAssistantTopic } from "@/features/knowledge-base/server/kb-retrieve";
import { prepareDatabase } from "@/lib/access/prepare-database";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getServerDeps } from "@/lib/server-deps";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Ask Archie, our AI study guide",
  description:
    "Archie is The Admission Architect's AI assistant. Ask about studying abroad and get answers from our published guides, or a clearly labelled general answer.",
  path: "/assistant",
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Chat({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const { about } = await searchParams;
  let signedIn = false;
  let topic: string | null = null;
  try {
    signedIn = (await getCurrentUser()) !== null;
    if (typeof about === "string") {
      const deps = getServerDeps();
      await prepareDatabase(deps);
      topic = await findAssistantTopic(about, deps);
    }
  } catch (error) {
    // The chat still works, as a guest with an empty box, if these can't be read.
    unstable_rethrow(error);
  }
  return <AssistantChat signedIn={signedIn} topic={topic} />;
}

export default function AssistantPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="Archie, your AI guide" icon={<ArchieMark size={40} tone="navy" />} description="Archie is an AI assistant, not a person. Answers come from our study-abroad guides where we have one, otherwise a general answer that says so." />
      <div className="mt-8">
        <Suspense fallback={<p className="text-ink-muted">Loading Archie…</p>}>
          <Chat searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
