import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { AssistantChat } from "@/features/knowledge-base/components/assistant-chat";

export const metadata: Metadata = {
  title: "AI assistant",
  description: "Ask questions and get answers from our published study-abroad guides.",
};

export default function AiAssistantPage() {
  return (
    <>
      <PageHeader title="AI assistant" description="Answers from our published study-abroad guides." />
      <div className="mt-8">
        <Suspense fallback={<p className="text-ink-muted">Loading the assistant…</p>}>
          <AssistantChat signedIn />
        </Suspense>
      </div>
    </>
  );
}
