import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";

import type { BetaResult, ResultView } from "../server/grading";

/** A beta test's results: Reading marks with no band, Writing as AI estimates, no overall band. */
export function PracticeTestResults({ result, beta }: { result: ResultView; beta: BetaResult }) {
  return (
    <div className="mt-3 flex flex-col gap-10">
      {beta.label ? <p><StatusPill tone="warning" className="whitespace-normal!">{beta.label}</StatusPill></p> : null}
      <section aria-labelledby="reading">
        <h2 id="reading" className="text-xl font-bold tracking-tight">Reading</h2>
        <p className="mt-2 text-3xl font-bold">{beta.reading.score} out of {beta.reading.outOf}</p>
        <p className="mt-1 text-ink-muted">We don&apos;t give a band, because a teacher hasn&apos;t checked these questions yet.</p>
      </section>
      <section aria-labelledby="writing">
        <h2 id="writing" className="text-xl font-bold tracking-tight">Writing: AI estimate (beta)</h2>
        <p className="mt-1 text-ink-muted">Marked by AI, not a teacher. It isn&apos;t an official score.</p>
        {result.status === "grading" ? <p role="status" className="mt-3 rounded-lg bg-brand-soft px-4 py-3">Your Writing is being marked. We&apos;ll let you know when it&apos;s ready.</p> : null}
        {result.essays.map((essay, index) => (
          <article key={index} className="mt-4 rounded-card border border-line bg-surface p-4">
            <h3 className="font-bold">Task {index + 1}: {essay.score !== null ? `estimated band ${essay.score}` : essay.waiting === "limit" ? "saved, but not marked yet" : essay.status === "needs_review" ? "waiting to be checked by our team" : "being marked"}</h3>
            <p className="text-sm text-ink-muted">{essay.words} words</p>
            {essay.waiting === "limit" ? <p className="mt-2 rounded-lg bg-brand-soft px-4 py-3">We&apos;ve reached our limit for AI marking for now. Your essay is saved, and we&apos;ll mark it as soon as we can. You don&apos;t need to do anything.</p> : null}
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
      <section aria-labelledby="next">
        <h2 id="next" className="text-xl font-bold tracking-tight">Speaking</h2>
        <p className="mt-1 mb-3 text-ink-muted">Take it, or see your result, on the test&apos;s page.</p>
        <Link href={`/mock-tests/${beta.formId}`} className={buttonClassName({ variant: "secondary" })}>Go to the test&apos;s page</Link>
      </section>
      <section aria-labelledby="review">
        <h2 id="review" className="text-xl font-bold tracking-tight">Reading answers and explanations</h2>
        {beta.passages.map((passage, passageIndex) => (
          <div key={passageIndex} className="mt-6">
            <h3 className="font-bold">Passage {passageIndex + 1}: {passage.title}</h3>
            <ul className="mt-3 flex flex-col gap-3">
              {passage.questions.map((question) => (
                <li key={question.numbers} className="rounded-card border border-line bg-surface p-4">
                  <p className="font-medium whitespace-pre-line"><span className="mr-2 font-bold">{question.numbers}</span>{question.stem}</p>
                  <ul className="mt-2 flex flex-col gap-1">
                    {question.parts.map((part) => (
                      <li key={part.number}>
                        {part.prompt ? <span className="font-semibold">{part.number} {part.prompt}: </span> : null}
                        <span className={part.right ? "font-semibold text-success" : "font-semibold text-danger"}>{part.right ? "✓ Correct" : part.yours ? "✗ Not correct" : "✗ No answer"}</span>
                        {part.yours ? <> · You: <strong>{part.yours}</strong></> : null}
                        {part.right ? null : <> · Answer: <strong>{part.correct}</strong></>}
                      </li>
                    ))}
                  </ul>
                  {question.explanation ? <p className="mt-2 text-ink-muted">{question.explanation}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
