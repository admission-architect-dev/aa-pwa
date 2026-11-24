import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { QuestionForm } from "@/features/mock-engine/components/authoring-forms";
import { RUBRICS } from "@/features/mock-engine/rubrics";
import { listStimuli } from "@/features/mock-engine/server/authoring";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "New question" };

async function NewQuestion() {
  await requirePermission("mock:author");
  const stimuli = await listStimuli();
  return <QuestionForm initial={null} stimuli={stimuli} rubrics={Object.entries(RUBRICS).map(([key, rubric]) => ({ key, label: rubric.label }))} />;
}

export default function NewQuestionPage() {
  return (
    <>
      <PageHeader title="New question" description="Saved as a draft until it is reviewed and published." />
      <div className="mt-6">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
          <NewQuestion />
        </Suspense>
      </div>
    </>
  );
}
