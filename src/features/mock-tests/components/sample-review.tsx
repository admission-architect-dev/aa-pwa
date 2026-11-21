"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { claimSample, dismissSample } from "../server/actions";
import type { SampleReview, SampleReviewQuestion } from "../server/sample-claim";

function ReviewItem({ question }: { question: SampleReviewQuestion }) {
  return (
    <li className="py-5">
      <p className="font-semibold">
        {question.number}. {question.stem}
      </p>
      <p className={question.correct ? "mt-2 text-success" : "mt-2 text-danger"}>
        {question.correct ? "Correct: " : "Your answer: "}
        {question.yourAnswer || "No answer"}
      </p>
      {question.correct ? null : <p className="mt-1">Correct answer: {question.correctAnswer}</p>}
      <p className="mt-2 text-ink-muted">{question.explanation}</p>
    </li>
  );
}

export function SampleReviewList({ review }: { review: SampleReview }) {
  return (
    <section aria-labelledby="sample-answers" className="mt-12 max-w-prose">
      <h2 id="sample-answers" className="text-2xl font-bold tracking-tight">
        Your answers
      </h2>
      <ol className="mt-3 divide-y divide-line">
        {review.questions.map((question) => (
          <ReviewItem key={question.id} question={question} />
        ))}
      </ol>
    </section>
  );
}

const startedFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

/** On a shared device the guest test may be someone else's, so the user decides (MOCK-13). */
export function ClaimSamplePrompt({ startedAt, finished }: { startedAt: string; finished: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function decide(action: typeof claimSample | typeof dismissSample) {
    startTransition(async () => {
      const result = await action({});
      if (result.ok) router.refresh();
      else setError(result.error.message);
    });
  }

  return (
    <section aria-labelledby="sample-claim" className="max-w-prose">
      <h1 id="sample-claim" className="text-3xl font-bold tracking-tight text-balance">
        Is this your test?
      </h1>
      <p className="mt-3 text-lg text-ink-muted">
        An IELTS sample was {finished ? "taken" : "started"} on this device on {startedFormat.format(new Date(startedAt))}. If it&apos;s yours, add it to your account{finished ? " to see the answers" : " and carry on"}.
      </p>
      {error ? (
        <div className="mt-4">
          <FormAlert tone="error">{error}</FormAlert>
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button size="lg" disabled={pending} onClick={() => decide(claimSample)}>
          Yes, add it to my account
        </Button>
        <Button size="lg" variant="secondary" disabled={pending} onClick={() => decide(dismissSample)}>
          No, it isn&apos;t mine
        </Button>
      </div>
    </section>
  );
}
