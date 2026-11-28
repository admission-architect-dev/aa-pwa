import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { buttonClassName } from "@/components/ui/button";
import { AiDraftForm } from "@/features/mock-engine/components/ai-draft-form";
import { EXAMS, QUESTION_TYPES } from "@/features/mock-engine/constants/engine.constants";
import { listQuestionsForAuthors } from "@/features/mock-engine/server/authoring";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Questions", description: "The mock test question bank." };

async function Questions() {
  await requirePermission("mock:author");
  const questions = await listQuestionsForAuthors({});
  if (questions.length === 0) return <EmptyState title="No questions yet" description="Write the first question for the mock test bank." />;
  return (
    <ul className="mt-6 divide-y divide-line rounded-card border border-line bg-surface">
      {questions.map((question) => (
        <li key={question._id}>
          <Link href={`/studio/questions/${question._id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{question.stem.slice(0, 120)}</span>
              <span className="block text-sm text-ink-muted">
                {EXAMS[question.exam].label} · {question.section.replace(/_/g, " ")} · {QUESTION_TYPES[question.type]} · {question.questionKey} v{question.version}
              </span>
            </span>
            <span className="rounded-full bg-canvas px-2.5 py-0.5 text-sm font-semibold capitalize">{question.status.replace("_", " ")}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function QuestionsPage() {
  return (
    <>
      <PageHeader
        title="Questions"
        description="Write questions and send them for review. An Admin publishes them."
        actions={<Link href="/studio/questions/new" className={buttonClassName()}>New question</Link>}
      />
      <section aria-labelledby="ai-draft" className="mt-6 rounded-card border border-line bg-surface p-5">
        <h2 id="ai-draft" className="mb-4 text-lg font-bold tracking-tight">Draft with AI</h2>
        <AiDraftForm />
      </section>
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Questions />
      </Suspense>
    </>
  );
}
