import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { EssayReviewForm, FormStatusButton, ScaleForm, TestFormBuilder } from "@/features/mock-engine/components/authoring-forms";
import { EXAMS, INTEGRITY_TYPES, ORIGINS } from "@/features/mock-engine/constants/engine.constants";
import { copyrightReport, listFormsForAdmin, listScales } from "@/features/mock-engine/server/authoring";
import { listEssaysForReview, listFlaggedAttempts } from "@/features/mock-engine/server/grading";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Question bank", description: "Mock test forms, score tables, essay reviews and integrity flags." };

async function Bank() {
  await requirePermission("mock:publish");
  const [forms, scales, essays, flagged, report] = await Promise.all([listFormsForAdmin(), listScales(), listEssaysForReview(), listFlaggedAttempts(), copyrightReport()]);
  return (
    <div className="mt-6 flex flex-col gap-12">
      <p>
        Questions, passages and audio are written in the <Link href="/studio/questions">Content Studio</Link>, where you also publish them.
      </p>
      <p>
        AI-written practice tests for all six exams are uploaded in <Link href="/admin/question-bank/practice-tests">Practice tests</Link>.
      </p>
      <section aria-labelledby="forms">
        <h2 id="forms" className="text-xl font-bold tracking-tight">Test forms</h2>
        <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
          {forms.map((form) => (
            <li key={form.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="block font-semibold">{form.title}</span>
                <span className="block text-sm text-ink-muted">
                  {form.formKey} · {EXAMS[form.exam].label} · {form.beta ? "beta practice test" : form.mode} · {form.sections} section(s){form.free ? " · free" : ""} · {form.status}
                </span>
              </span>
              {form.beta ? <Link href={`/admin/question-bank/practice-tests/${form.id}`} className="font-semibold">Preview, publish or unpublish</Link> : <FormStatusButton formId={form.id} status={form.status} />}
            </li>
          ))}
        </ul>
        <div className="mt-6 rounded-card border border-line bg-surface p-4">
          <h3 className="mb-3 font-semibold">New form</h3>
          <TestFormBuilder />
        </div>
      </section>
      <section aria-labelledby="scales">
        <h2 id="scales" className="text-xl font-bold tracking-tight">Score tables</h2>
        <ul className="mt-4 flex flex-col gap-1">
          {scales.map((scale) => (
            <li key={`${scale.exam}-${scale.section}`}>
              {EXAMS[scale.exam].label} {scale.section}: version {scale.version}, {scale.rows} rows. {scale.sourceNote}
            </li>
          ))}
        </ul>
        <div className="mt-6 rounded-card border border-line bg-surface p-4">
          <h3 className="mb-3 font-semibold">New table version</h3>
          <ScaleForm />
        </div>
      </section>
      <section aria-labelledby="essays">
        <h2 id="essays" className="text-xl font-bold tracking-tight">Essays waiting for an examiner ({essays.length})</h2>
        {essays.map((essay) => (
          <article key={essay.id} className="mt-4 rounded-card border border-line bg-surface p-4">
            <p className="text-sm text-ink-muted">{essay.rubric} · {essay.words} words</p>
            <p className="mt-2 max-h-64 overflow-y-auto whitespace-pre-line">{essay.text}</p>
            <div className="mt-4">
              <EssayReviewForm gradeId={essay.id} criteria={essay.criteria} />
            </div>
          </article>
        ))}
      </section>
      <section aria-labelledby="integrity">
        <h2 id="integrity" className="text-xl font-bold tracking-tight">Integrity flags</h2>
        <p className="text-sm text-ink-muted">For staff awareness only. Nothing is blocked automatically.</p>
        <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
          {flagged.map((attempt) => (
            <li key={attempt.id} className="px-4 py-3">
              <p className="font-semibold">{attempt.exam} attempt {attempt.id.slice(0, 8)}</p>
              <ul className="text-sm text-ink-muted">
                {attempt.flags.map((flag, index) => (
                  <li key={index}>{INTEGRITY_TYPES[flag.type as keyof typeof INTEGRITY_TYPES] ?? flag.type}: {flag.detail}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="copyright">
        <h2 id="copyright" className="text-xl font-bold tracking-tight">Copyright report</h2>
        <ul className="mt-3">
          {Object.entries(report.byOrigin).map(([origin, count]) => (
            <li key={origin}>{ORIGINS[origin as keyof typeof ORIGINS] ?? origin}: {count}</li>
          ))}
        </ul>
        <p className="mt-2">
          {report.licensedWithoutNote.length === 0 ? "Every licensed item has a source note." : `Licensed items without a source note: ${report.licensedWithoutNote.join(", ")}`}
        </p>
      </section>
    </div>
  );
}

export default function QuestionBankPage() {
  return (
    <>
      <PageHeader title="Question bank" description="Mock test forms, score tables, essay reviews and integrity flags." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Bank />
      </Suspense>
    </>
  );
}
