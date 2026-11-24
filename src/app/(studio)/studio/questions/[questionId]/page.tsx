import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { QuestionForm, QuestionWorkflow } from "@/features/mock-engine/components/authoring-forms";
import { RUBRICS } from "@/features/mock-engine/rubrics";
import { getQuestionForAuthors, listStimuli } from "@/features/mock-engine/server/authoring";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Question" };

async function Question({ params }: { params: Promise<{ questionId: string }> }) {
  const user = await requirePermission("mock:author");
  const { questionId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(questionId)) notFound();
  const [question, stimuli] = await Promise.all([getQuestionForAuthors(questionId), listStimuli()]);
  if (!question) notFound();
  return (
    <>
      <PageHeader
        title={`${question.questionKey} v${question.version}`}
        description={`Status: ${question.status.replace("_", " ")}. Saving a live or in-review question creates the next version as a draft.`}
      />
      <div className="mt-6">
        <QuestionWorkflow questionId={question._id} status={question.status} canPublish={user.permissions.has("mock:publish")} />
      </div>
      <div className="mt-8">
        <QuestionForm initial={question} stimuli={stimuli} rubrics={Object.entries(RUBRICS).map(([key, rubric]) => ({ key, label: rubric.label }))} />
      </div>
      <p className="mt-8">
        <Link href="/studio/questions">Back to questions</Link>
      </p>
    </>
  );
}

export default function QuestionPage(props: PageProps<"/studio/questions/[questionId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <Question params={props.params} />
    </Suspense>
  );
}
