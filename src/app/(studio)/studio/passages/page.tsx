import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { AudioUploadForm, PassageForm } from "@/features/mock-engine/components/authoring-forms";
import { EXAMS } from "@/features/mock-engine/constants/engine.constants";
import { listStimuli } from "@/features/mock-engine/server/authoring";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Passages and audio", description: "Reading passages, data sets and listening tracks." };

async function Passages() {
  await requirePermission("mock:author");
  const stimuli = await listStimuli();
  return (
    <div className="mt-6 flex flex-col gap-10">
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {stimuli.map((stimulus) => (
          <li key={stimulus.id} className="px-4 py-3">
            <span className="font-semibold">{stimulus.title}</span> <span className="text-sm text-ink-muted">· {EXAMS[stimulus.exam].label} · {stimulus.kind}</span>
          </li>
        ))}
      </ul>
      <section aria-labelledby="new-passage">
        <h2 id="new-passage" className="mb-3 text-lg font-semibold">New passage or data set</h2>
        <PassageForm />
      </section>
      <section aria-labelledby="new-audio">
        <h2 id="new-audio" className="mb-3 text-lg font-semibold">Upload a listening recording</h2>
        <AudioUploadForm />
      </section>
    </div>
  );
}

export default function PassagesPage() {
  return (
    <>
      <PageHeader title="Passages and audio" description="Shared material that questions refer to." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Passages />
      </Suspense>
    </>
  );
}
