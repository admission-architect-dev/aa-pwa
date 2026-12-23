"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { startMockAttempt } from "../server/actions";
import { QuestionField } from "./question-field";
import { formatRemaining, type RunningView, useTestSession } from "./use-test-session";

/** Plays a listening track once: fetched a single time, then played from memory. */
function AudioOnce({ attemptId, stimulusId, title }: { attemptId: string; stimulusId: string; title: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    const response = await fetch(`/api/v1/mock/media?attemptId=${attemptId}&stimulusId=${stimulusId}`);
    if (!response.ok) {
      setError(response.status === 403 ? "This recording has already been played." : "The recording couldn't be loaded.");
      return;
    }
    setUrl(URL.createObjectURL(await response.blob()));
  };
  if (error) return <p className="text-danger">{error}</p>;
  if (!url) return <Button variant="secondary" onClick={() => void load()}>Play {title}</Button>;
  return <audio src={url} controls autoPlay className="w-full" />;
}

/** The timed test for every exam except the beta IELTS tests (see practice-test-runner.tsx). */
export function TestRunner({ view }: { view: RunningView }) {
  const current = view.current;
  const { answers, change, onPaste, status, error, finish, finishing, remaining } = useTestSession(view);
  const stimuli = new Map(current.stimuli.map((stimulus) => [stimulus.id, stimulus]));

  return (
    <div className="mt-6">
      <div className="sticky top-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 sm:-mx-6 sm:px-6">
        <p className="font-semibold">
          {current.title} <span className="text-sm font-normal text-ink-muted">(section {current.index + 1} of {view.sections.length})</span>
        </p>
        <p role="timer" aria-live="off" className={remaining < 5 * 60_000 ? "font-bold text-danger" : "font-bold"}>
          {formatRemaining(remaining)} left
        </p>
        <p className="text-sm text-ink-muted" aria-live="polite">
          {status === "saved" ? "All answers saved" : status === "saving" ? "Saving…" : "Offline: answers will save when you reconnect"}
        </p>
      </div>
      {error ? <div className="mt-4"><FormAlert tone="error">{error}</FormAlert></div> : null}

      <div className="mt-6 grid gap-8 lg:grid-cols-2">
        {current.stimuli.length > 0 ? (
          <div className="flex flex-col gap-6 lg:max-h-[75dvh] lg:overflow-y-auto">
            {current.stimuli.map((stimulus) => (
              <article key={stimulus.id} className="rounded-card border border-line bg-surface p-5">
                <h2 className="text-lg font-bold">{stimulus.title}</h2>
                {stimulus.hasAudio ? <div className="mt-3"><AudioOnce attemptId={view.attemptId} stimulusId={stimulus.id} title={stimulus.title} /></div> : null}
                {stimulus.paragraphs.map((paragraph, index) => <p key={index} className="mt-3 leading-7">{paragraph}</p>)}
              </article>
            ))}
          </div>
        ) : null}
        <ol className="flex flex-col gap-6">
          {current.questions.map((question, index) => {
            const name = `q-${question.id}`;
            return (
              <li key={question.id} className="rounded-card border border-line bg-surface p-4">
                <p id={`${name}-stem`} className="font-medium whitespace-pre-line">
                  <span className="mr-2 font-bold">{index + 1}.</span>
                  {question.stem}
                </p>
                {question.stimulusId && stimuli.get(question.stimulusId) && current.stimuli.length > 1 ? (
                  <p className="text-sm text-ink-muted">Uses: {stimuli.get(question.stimulusId)?.title}</p>
                ) : null}
                <div className="mt-3" role="group" aria-labelledby={`${name}-stem`}>
                  <QuestionField question={question} value={answers[question.id]} onChange={(value) => change(question.id, value)} onPaste={onPaste} />
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Button onClick={finish} disabled={finishing}>
          {finishing ? "Finishing…" : current.isLast ? "Submit test" : "Finish this section"}
        </Button>
        <p className="text-sm text-ink-muted">You can&apos;t come back to a section once it&apos;s finished.</p>
      </div>
    </div>
  );
}

export function StartTestButton({ formId, label }: { formId: string; label: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex flex-col gap-1">
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await startMockAttempt({ formId });
            if (!result.ok) {
              setError(result.error.message);
              return;
            }
            router.push(`/mock-tests/attempts/${result.data.attemptId}`);
          })
        }
      >
        {pending ? "Starting…" : label}
      </Button>
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </span>
  );
}
