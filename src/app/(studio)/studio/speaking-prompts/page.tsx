import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { PromptStatusButton, SpeakingPromptForm } from "@/features/speaking-ai/components/speaking-controls";
import { listPrompts } from "@/features/speaking-ai/server/speaking";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Speaking prompts", description: "The reviewed IELTS Speaking prompt bank." };

async function Prompts() {
  const user = await requirePermission("mock:author");
  const prompts = await listPrompts();
  return (
    <div className="mt-6 flex flex-col gap-10">
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {prompts.map((prompt) => (
          <li key={prompt._id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
            <span>
              <span className="block font-semibold">Part {prompt.part}: {prompt.topic} <span className="text-sm font-normal text-ink-muted">({prompt.status})</span></span>
              <span className="block text-sm text-ink-muted">{prompt.questions.join(" · ")}</span>
            </span>
            <PromptStatusButton promptId={prompt._id} status={prompt.status} canPublish={user.permissions.has("mock:publish")} />
          </li>
        ))}
      </ul>
      <section aria-labelledby="new-prompt">
        <h2 id="new-prompt" className="mb-3 text-lg font-semibold">New prompt</h2>
        <SpeakingPromptForm />
      </section>
    </div>
  );
}

export default function SpeakingPromptsPage() {
  return (
    <>
      <PageHeader title="Speaking prompts" description="Students only get prompts an Admin has published." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Prompts />
      </Suspense>
    </>
  );
}
