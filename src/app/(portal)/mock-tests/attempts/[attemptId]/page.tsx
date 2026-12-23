import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { PracticeTestResults } from "@/features/mock-engine/components/practice-test-results";
import { PracticeTestRunner } from "@/features/mock-engine/components/practice-test-runner";
import { TestRunner } from "@/features/mock-engine/components/test-runner";
import { BETA_LABEL } from "@/features/mock-engine/constants/engine.constants";
import { getCandidateView } from "@/features/mock-engine/server/attempts";
import { getResult } from "@/features/mock-engine/server/grading";
import { requireUser } from "@/lib/auth/require";
import { AppError } from "@/lib/errors/app-error";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Mock test", robots: { index: false } };

async function Attempt({ params }: { params: Promise<{ attemptId: string }> }) {
  const user = await requireUser();
  const { attemptId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(attemptId)) notFound();
  const view = await getCandidateView(user, attemptId, getServerDeps()).catch((error: unknown) => {
    if (error instanceof AppError && error.status === 404) notFound();
    throw error;
  });
  if (view.beta && view.current) {
    return (
      <>
        <PageHeader title={view.title} description={BETA_LABEL} />
        <PracticeTestRunner key={view.current.key} view={{ ...view, current: view.current }} />
      </>
    );
  }
  if (view.status === "in_progress" && view.current) {
    return (
      <>
        <PageHeader title={view.title} description="Your answers save automatically. The timer is kept by our server." />
        <TestRunner key={view.current.key} view={{ ...view, current: view.current }} />
      </>
    );
  }
  const result = await getResult(user, attemptId);
  if (!result) notFound();
  if (result.beta) {
    return (
      <>
        <PageHeader title={result.title} description="Your results. These are estimates, not an official score." />
        <PracticeTestResults result={result} beta={result.beta} />
        <p className="mt-8"><Link href="/mock-tests">Back to mock tests</Link></p>
      </>
    );
  }
  return (
    <>
      <PageHeader title={result.title} description={`${result.exam} · estimated results, not an official score`} />
      {result.status === "grading" ? (
        <p className="mt-6 rounded-lg bg-brand-soft px-4 py-3">Your essays are being marked. We&apos;ll let you know when your full results are ready.</p>
      ) : null}
      {result.overall !== null ? <p className="mt-6 text-2xl font-bold">Estimated overall: {result.overall}</p> : null}
      <ul className="mt-6 grid gap-3 sm:grid-cols-3">
        {result.sections.map((section) => (
          <li key={section.key} className="rounded-card border border-line bg-surface p-4">
            <p className="font-semibold">{section.title}</p>
            <p className="text-2xl font-bold">{section.scaled ?? "–"}</p>
            {section.max > 0 ? <p className="text-sm text-ink-muted">{section.raw} of {section.max} marks</p> : null}
          </li>
        ))}
      </ul>
      {result.essays.length > 0 ? (
        <section aria-labelledby="essays" className="mt-10">
          <h2 id="essays" className="text-xl font-bold tracking-tight">Writing feedback</h2>
          {result.essays.map((essay, index) => (
            <article key={index} className="mt-4 rounded-card border border-line bg-surface p-4">
              <p className="font-semibold">{essay.stem}</p>
              <p className="text-sm text-ink-muted">{essay.words} words · {essay.score !== null ? `estimated ${essay.score}` : essay.status === "needs_review" ? "being checked by an examiner" : "being marked"}</p>
              {essay.criteria.length > 0 ? (
                <dl className="mt-3 flex flex-col gap-2">
                  {essay.criteria.map((criterion) => (
                    <div key={criterion.name}>
                      <dt className="font-semibold">{criterion.name}: {criterion.score}</dt>
                      <dd className="text-ink-muted">{criterion.feedback}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </article>
          ))}
        </section>
      ) : null}
      {result.questions.length > 0 ? (
        <section aria-labelledby="review" className="mt-10">
          <h2 id="review" className="text-xl font-bold tracking-tight">Answers and explanations</h2>
          <ol className="mt-4 flex flex-col gap-3">
            {result.questions.map((question, index) => (
              <li key={index} className="rounded-card border border-line bg-surface p-4">
                <p className="font-medium whitespace-pre-line">{index + 1}. {question.stem}</p>
                <p className="mt-2 text-sm">Your answer: <strong>{question.yourAnswer || "(none)"}</strong> · Correct: <strong>{question.correctAnswer}</strong> · {question.marks}/{question.maxMarks}</p>
                {question.explanation ? <p className="mt-1 text-sm text-ink-muted">{question.explanation}</p> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <p className="mt-8"><Link href="/mock-tests">Back to mock tests</Link></p>
    </>
  );
}

export default function AttemptPage(props: PageProps<"/mock-tests/attempts/[attemptId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading your test…</p>}>
      <Attempt params={props.params} />
    </Suspense>
  );
}
