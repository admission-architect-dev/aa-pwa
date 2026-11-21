import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { AssistantChat } from "@/features/knowledge-base/components/assistant-chat";
import { getCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = {
  title: "AI study-abroad assistant",
  description: "Ask questions about studying abroad and get answers from Admission Architect's published guides.",
  alternates: { canonical: "/assistant" },
};

async function Chat() {
  await connection();
  let signedIn = false;
  try {
    signedIn = (await getCurrentUser()) !== null;
  } catch (error) {
    // The chat still works as a guest if the session can't be read.
    unstable_rethrow(error);
  }
  return <AssistantChat signedIn={signedIn} />;
}

export default function AssistantPage() {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="AI assistant" description="Answers from our published study-abroad guides." />
      <div className="mt-8">
        <Suspense fallback={<p className="text-ink-muted">Loading the assistant…</p>}>
          <Chat />
        </Suspense>
      </div>
    </div>
  );
}
