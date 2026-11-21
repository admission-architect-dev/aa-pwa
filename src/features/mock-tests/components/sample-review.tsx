"use client";

import { useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { claimSample } from "../server/actions";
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

/** For a signed-in user whose finished test is still a guest attempt in this browser (MOCK-13). */
export function ClaimSampleButton() {
  const [pending, startTransition] = useTransition();
  const [review, setReview] = useState<SampleReview | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (review) return <SampleReviewList review={review} />;
  return (
    <div className="mt-8 flex max-w-prose flex-col items-start gap-3">
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      <Button
        size="lg"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await claimSample({});
            if (result.ok) setReview(result.data);
            else setError(result.error.message);
          })
        }
      >
        {pending ? "Loading your answers…" : "Show my answers"}
      </Button>
    </div>
  );
}
