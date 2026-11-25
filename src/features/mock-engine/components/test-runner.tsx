"use client";

import { useRouter } from "next/navigation";
import { type ClipboardEvent, useCallback, useEffect, useRef, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import type { CandidateView } from "../server/attempts";
import { finishMockSection, recordMockIntegrity, saveMockAnswers, startMockAttempt } from "../server/actions";

type Value = string | string[];
type Current = NonNullable<CandidateView["current"]>;

const TFNG = ["TRUE", "FALSE", "NOT GIVEN"];

function words(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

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

/** MOCK-04: sequence numbers grow with time, so a later edit always wins (also across reloads). Only called from input events. */
const nextSeq = () => Date.now();

/**
 * The timed test (SRD 4.8). The server owns the deadline; this timer only
 * displays it. Answers save on change and every 15 seconds; failed saves are
 * kept and retried when the connection returns (step 8).
 */
export function TestRunner({ view }: { view: CandidateView & { current: Current } }) {
  const router = useRouter();
  const current = view.current;
  const [answers, setAnswers] = useState<Record<string, Value>>(() => Object.fromEntries(Object.entries(current.answers).map(([id, answer]) => [id, answer.value])));
  const storageKey = `mock-pending:${view.attemptId}`;
  const pending = useRef(new Map<string, { value: Value; seq: number }>());
  const persist = useCallback(() => {
    try {
      if (pending.current.size === 0) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, JSON.stringify([...pending.current.entries()]));
    } catch {
      // Private windows or full storage: the in-memory queue still retries.
    }
  }, [storageKey]);
  const [status, setStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [error, setError] = useState<string | null>(null);
  const [finishing, startFinish] = useTransition();
  const [offset] = useState(() => Date.parse(current.serverNow) - Date.now());
  const deadline = Date.parse(current.deadlineAt);
  const [now, setNow] = useState(() => Date.now() + offset);

  const flush = useCallback(async () => {
    if (pending.current.size === 0) return;
    setStatus("saving");
    const batch = [...pending.current.entries()].slice(0, 100);
    try {
      const result = await saveMockAnswers({ attemptId: view.attemptId, answers: batch.map(([questionId, entry]) => ({ questionId, value: entry.value, seq: entry.seq })) });
      if (!result.ok) {
        if (result.error.code === "SECTION_CLOSED") {
          pending.current.clear();
          persist();
          router.refresh();
          return;
        }
        setError(result.error.message);
      }
      // Only drop what was sent and hasn't changed since.
      for (const [questionId, entry] of batch) if (pending.current.get(questionId)?.seq === entry.seq) pending.current.delete(questionId);
      persist();
    } catch {
      setStatus("offline");
      return;
    }
    setStatus(pending.current.size === 0 ? "saved" : "saving");
  }, [persist, router, view.attemptId]);

  // Answers left from a closed tab or a lost connection are sent once on load.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (!stored) return;
      for (const [questionId, entry] of JSON.parse(stored) as [string, { value: Value; seq: number }][]) {
        if (!pending.current.has(questionId)) pending.current.set(questionId, entry);
      }
    } catch {
      return;
    }
    const timer = setTimeout(() => void flush(), 0);
    return () => clearTimeout(timer);
  }, [flush, storageKey]);

  // Timer (display only) and the 15-second autosave.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now() + offset), 1000);
    const save = setInterval(() => void flush(), 15_000);
    const online = () => void flush();
    window.addEventListener("online", online);
    return () => {
      clearInterval(tick);
      clearInterval(save);
      window.removeEventListener("online", online);
    };
  }, [flush, offset]);

  // When time is up, the server has closed the section: reload to get the next one.
  useEffect(() => {
    if (now > deadline + 6_000) {
      void flush().then(() => router.refresh());
    }
  }, [now, deadline, flush, router]);

  // MOCK-09: leaving the tab is reported (not blocked).
  useEffect(() => {
    let last = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && Date.now() - last > 30_000) {
        last = Date.now();
        void recordMockIntegrity({ attemptId: view.attemptId, type: "tab_hidden", detail: current.title });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [current.title, view.attemptId]);

  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  function change(questionId: string, value: Value) {
    setAnswers((previous) => ({ ...previous, [questionId]: value }));
    pending.current.set(questionId, { value, seq: nextSeq() });
    persist();
    setStatus("saving");
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void flush(), 800);
  }

  function onPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const length = event.clipboardData.getData("text").length;
    if (length > 20) void recordMockIntegrity({ attemptId: view.attemptId, type: "paste", detail: `${length} characters pasted` });
  }

  function finish() {
    startFinish(async () => {
      await flush();
      const result = await finishMockSection({ attemptId: view.attemptId });
      if (!result.ok) setError(result.error.message);
      router.refresh();
    });
  }

  const remaining = deadline - now;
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
            const value = answers[question.id];
            const text = typeof value === "string" ? value : "";
            const list = Array.isArray(value) ? value : [];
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
                  {question.type === "single_choice" || question.type === "true_false_not_given" ? (
                    <div className="flex flex-col gap-2">
                      {(question.options.length > 0 ? question.options : TFNG).map((option) => (
                        <label key={option} className="flex items-center gap-2">
                          <input type="radio" name={name} checked={text === option} onChange={() => change(question.id, option)} />
                          {option}
                        </label>
                      ))}
                    </div>
                  ) : question.type === "multiple_choice" ? (
                    <div className="flex flex-col gap-2">
                      {question.options.map((option) => (
                        <label key={option} className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={list.includes(option)}
                            onChange={(event) => change(question.id, event.target.checked ? [...list, option] : list.filter((item) => item !== option))}
                          />
                          {option}
                        </label>
                      ))}
                    </div>
                  ) : question.type === "matching" ? (
                    <div className="flex flex-col gap-2">
                      {question.prompts.map((prompt, promptIndex) => (
                        <label key={prompt} className="flex flex-wrap items-center gap-2">
                          <span className="min-w-40">{prompt}</span>
                          <select
                            value={list[promptIndex] ?? ""}
                            onChange={(event) => {
                              const next = [...list];
                              while (next.length < question.prompts.length) next.push("");
                              next[promptIndex] = event.target.value;
                              change(question.id, next);
                            }}
                            className={`${inputClassName()} w-auto`}
                          >
                            <option value="">Choose…</option>
                            {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
                          </select>
                        </label>
                      ))}
                    </div>
                  ) : question.type === "essay" ? (
                    <div className="flex flex-col gap-1">
                      <textarea
                        value={text}
                        onChange={(event) => change(question.id, event.target.value)}
                        onPaste={onPaste}
                        rows={14}
                        spellCheck={false}
                        aria-label="Your answer"
                        className={`${inputClassName()} py-2 font-normal`}
                      />
                      <span className="text-sm text-ink-muted">{words(text)} words{question.minWords ? ` (at least ${question.minWords})` : ""}</span>
                    </div>
                  ) : (
                    <input
                      value={text}
                      onChange={(event) => change(question.id, event.target.value)}
                      inputMode={question.type === "numeric" ? "decimal" : "text"}
                      aria-label="Your answer"
                      maxLength={200}
                      className={`${inputClassName()} max-w-md`}
                    />
                  )}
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
