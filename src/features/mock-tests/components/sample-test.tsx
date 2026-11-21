"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { MAX_ANSWER_LENGTH, type MockItemType, SAVE_GRACE_SECONDS } from "../constants/mock.constants";
import { saveSampleAnswers, submitSample } from "../server/actions";
import type { SampleAttemptView } from "../server/sample-attempts";
import type { PublicForm, PublicQuestion } from "../server/sample-reads";
import { AnswerQueue, formatClock, groupQuestions } from "../utils/answer-queue";

type InProgress = Extract<SampleAttemptView, { status: "in_progress" }>;
type SaveState = "saved" | "saving" | "retrying";

const AUTOSAVE_MS = 15_000;
const CHANGE_DELAY_MS = 800;
const subscribeNever = () => () => undefined;

const INSTRUCTIONS: Readonly<Record<MockItemType, string>> = {
  true_false_not_given: "Do these statements agree with the passage? Choose True, False, or Not Given if the passage doesn't say.",
  single_choice: "Choose the best answer.",
  gap_fill: "Complete each sentence with one word from the passage.",
};

const SAVE_LABELS: Readonly<Record<SaveState, string>> = {
  saved: "All answers saved",
  saving: "Saving…",
  retrying: "Not saved yet. Retrying…",
};

function Passage({ passage }: { passage: PublicForm["passage"] }) {
  return (
    <article className="max-w-prose">
      <h2 className="text-2xl font-bold tracking-tight text-balance">{passage.title}</h2>
      <div className="mt-6 space-y-5 leading-7">
        {passage.paragraphs.map((paragraph) => {
          const lettered = /^([A-Z])\s{2,}([\s\S]+)$/.exec(paragraph);
          return (
            <p key={paragraph.slice(0, 40)} className={lettered ? "relative pl-8" : undefined}>
              {lettered ? <span className="absolute left-0 font-bold text-brand-strong">{lettered[1]}</span> : null}
              {lettered ? lettered[2] : paragraph}
            </p>
          );
        })}
      </div>
    </article>
  );
}

function QuestionField({ question, value, onChange }: { question: PublicQuestion; value: string; onChange: (value: string) => void }) {
  if (question.type === "gap_fill") {
    return (
      <div id={`q-${question.number}`} className="scroll-mt-40">
        <label htmlFor={`answer-${question.id}`} className="block">
          <span className="font-semibold">{question.number}. </span>
          {question.stem}
        </label>
        <input
          id={`answer-${question.id}`}
          value={value}
          maxLength={MAX_ANSWER_LENGTH}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
          className="mt-2 min-h-11 w-full max-w-xs rounded-lg border border-line-strong bg-surface px-3 text-base"
        />
      </div>
    );
  }
  const inline = question.type === "true_false_not_given";
  return (
    <fieldset id={`q-${question.number}`} className="scroll-mt-40">
      <legend>
        <span className="font-semibold">{question.number}. </span>
        {question.stem}
      </legend>
      <div className={clsx("mt-2 flex gap-2", inline ? "flex-wrap" : "flex-col")}>
        {question.options.map((option) => (
          <label key={option} className="cursor-pointer">
            <input type="radio" name={question.id} value={option} checked={value === option} onChange={() => onChange(option)} className="peer sr-only" />
            <span className="inline-flex min-h-11 w-full items-center rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:text-brand-strong peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-1">
              {option}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** The timed test. The server owns the deadline; this clock is display only (MOCK-03). */
export function SampleTest({ form, attempt }: { form: PublicForm; attempt: InProgress }) {
  const router = useRouter();
  const interactive = useSyncExternalStore(subscribeNever, () => true, () => false);
  const totalMs = form.minutes * 60_000;
  const initialRemaining = Date.parse(attempt.deadlineAt) - Date.parse(attempt.serverNow);
  const [remaining, setRemaining] = useState(initialRemaining);
  const [announcement, setAnnouncement] = useState("");
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(attempt.answers).map(([id, answer]) => [id, answer.value])));
  const [queue] = useState(() => new AnswerQueue(Math.max(0, ...Object.values(attempt.answers).map((answer) => answer.seq))));
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [panel, setPanel] = useState<"passage" | "questions">("passage");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, startSubmit] = useTransition();
  const sending = useRef<Promise<boolean> | null>(null);
  const finished = useRef(false);
  const changeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const send = useCallback(async (): Promise<boolean> => {
    try {
      while (queue.hasPending) {
        setSaveState("saving");
        const batch = queue.take();
        const result = await saveSampleAnswers({ answers: batch });
        if (!result.ok) {
          if (result.error.code === "SECTION_CLOSED" || result.error.code === "NOT_FOUND") {
            router.refresh();
            return false;
          }
          setSaveState("retrying");
          return false;
        }
        queue.ack(batch);
      }
      setSaveState("saved");
      return true;
    } catch {
      setSaveState("retrying");
      return false;
    }
  }, [queue, router]);

  /** One save at a time: a second caller waits for the save already running. */
  const flush = useCallback((): Promise<boolean> => {
    sending.current ??= send().finally(() => {
      sending.current = null;
    });
    return sending.current;
  }, [send]);

  /**
   * By hand: unsaved answers stop the submit. At time-up the server finishes the
   * test itself on the next read, so this only saves, waits out the grace and refreshes.
   */
  const finish = useCallback((timeUp = false) => {
    if (finished.current) return;
    finished.current = true;
    startSubmit(async () => {
      try {
        if (changeTimer.current) clearTimeout(changeTimer.current);
        await flush();
        // An answer typed during that save still needs sending before scoring.
        if (queue.hasPending) await flush();
        if (timeUp) {
          await new Promise((resolve) => setTimeout(resolve, (SAVE_GRACE_SECONDS + 1) * 1000));
          router.refresh();
          return;
        }
        if (queue.hasPending) {
          setError("Some answers haven't saved. Check your connection and try again.");
          finished.current = false;
          setConfirming(false);
          return;
        }
        const result = await submitSample({});
        if (result.ok) {
          router.refresh();
          return;
        }
        setError(result.error.message);
      } catch {
        if (timeUp) {
          router.refresh();
          return;
        }
        setError("We couldn't reach the server. Check your connection and try again.");
      }
      finished.current = false;
      setConfirming(false);
    });
  }, [flush, queue, router]);

  useEffect(() => {
    // A refresh brings a new server time: start counting again from it.
    finished.current = false;
    const startedAt = performance.now();
    let warned = initialRemaining <= 60_000 ? 1 : initialRemaining <= 300_000 ? 5 : 0;
    const tick = () => {
      const left = initialRemaining - (performance.now() - startedAt);
      setRemaining(left);
      if (left <= 60_000 && warned !== 1) {
        warned = 1;
        setAnnouncement("One minute left.");
      } else if (left <= 300_000 && warned === 0) {
        warned = 5;
        setAnnouncement("Five minutes left.");
      }
      if (left <= 0) finish(true);
    };
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [initialRemaining, finish]);

  useEffect(() => {
    const save = () => void flush();
    const autosave = setInterval(save, AUTOSAVE_MS);
    // A sleeping phone stops this page's clock, so ask the server for the time on waking.
    const onVisibility = () => {
      if (document.visibilityState === "hidden") save();
      else router.refresh();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) router.refresh();
    };
    const onOnline = () => {
      save();
      if (finished.current) router.refresh();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(autosave);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
      if (changeTimer.current) clearTimeout(changeTimer.current);
    };
  }, [flush, router]);

  function answer(id: string, value: string) {
    setValues((current) => ({ ...current, [id]: value }));
    queue.set(id, value);
    setSaveState("saving");
    if (changeTimer.current) clearTimeout(changeTimer.current);
    changeTimer.current = setTimeout(() => void flush(), CHANGE_DELAY_MS);
  }

  function jumpTo(number: number) {
    setPanel("questions");
    requestAnimationFrame(() => document.getElementById(`q-${number}`)?.scrollIntoView({ block: "start" }));
  }

  const answered = form.questions.filter((question) => (values[question.id] ?? "").trim() !== "").length;
  const unanswered = form.questions.length - answered;
  const low = remaining <= 300_000;

  return (
    <div>
      <div className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="h-1 bg-line" aria-hidden="true">
          <div className={clsx("h-full", low ? "bg-accent" : "bg-brand")} style={{ width: `${Math.max(0, Math.min(100, (remaining / totalMs) * 100))}%` }} />
        </div>
        <div className="mx-auto flex max-w-content items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <div>
            <p role="timer" aria-label="Time left" className={clsx("text-2xl font-bold tabular-nums", low && "text-warning")}>
              {formatClock(remaining)}
            </p>
            <p aria-live="polite" className="text-xs text-ink-muted">
              {SAVE_LABELS[saveState]}
            </p>
            <p aria-live="polite" className="sr-only">
              {announcement}
            </p>
          </div>
          <div role="group" aria-label="Show" className="flex rounded-lg border border-line-strong lg:hidden">
            {(["passage", "questions"] as const).map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={panel === name}
                onClick={() => setPanel(name)}
                className={clsx("min-h-11 px-3 text-sm font-semibold capitalize first:rounded-l-lg last:rounded-r-lg", panel === name ? "bg-brand text-on-brand" : "text-ink")}
              >
                {name}
              </button>
            ))}
          </div>
          <p className="hidden text-sm font-semibold tabular-nums lg:block">
            {answered} of {form.questions.length} answered
          </p>
        </div>
      </div>

      <fieldset disabled={!interactive || submitting} className="mx-auto grid max-w-content gap-10 px-4 py-8 sm:px-6 lg:grid-cols-2">
        <legend className="sr-only">{form.title}</legend>
        <div className={clsx(panel !== "passage" && "hidden", "lg:block")}>
          <Passage passage={form.passage} />
        </div>
        <div className={clsx(panel !== "questions" && "hidden", "lg:block")}>
          <nav aria-label="Jump to a question" className="flex flex-wrap gap-1.5">
            {form.questions.map((question) => {
              const done = (values[question.id] ?? "").trim() !== "";
              return (
                <button
                  key={question.id}
                  type="button"
                  aria-label={`Question ${question.number}, ${done ? "answered" : "not answered"}`}
                  onClick={() => jumpTo(question.number)}
                  className={clsx("size-11 rounded-lg border text-sm font-semibold tabular-nums", done ? "border-brand bg-brand-soft text-brand-strong" : "border-line-strong bg-surface")}
                >
                  {question.number}
                </button>
              );
            })}
          </nav>
          <div className="mt-8 space-y-10">
            {groupQuestions(form.questions).map((group) => (
              <section key={group.first} aria-labelledby={`group-${group.first}`}>
                <h2 id={`group-${group.first}`} className="text-lg font-bold">
                  Questions {group.first}–{group.last}
                </h2>
                <p className="mt-1 text-sm text-ink-muted">{INSTRUCTIONS[group.type]}</p>
                <div className="mt-5 space-y-6">
                  {group.questions.map((question) => (
                    <QuestionField key={question.id} question={question} value={values[question.id] ?? ""} onChange={(value) => answer(question.id, value)} />
                  ))}
                </div>
              </section>
            ))}
          </div>
          <div className="mt-10 flex flex-col items-start gap-3 border-t border-line pt-6">
            {error ? <FormAlert tone="error">{error}</FormAlert> : null}
            {confirming ? (
              <>
                <p className="font-semibold">{unanswered > 0 ? `You have ${unanswered} unanswered ${unanswered === 1 ? "question" : "questions"}. Finish anyway?` : "Finish the test and see your score?"}</p>
                <div className="flex flex-wrap gap-2">
                  <Button size="lg" onClick={() => finish()}>
                    {submitting ? "Finishing…" : "Finish the test"}
                  </Button>
                  <Button size="lg" variant="secondary" onClick={() => setConfirming(false)}>
                    Keep working
                  </Button>
                </div>
              </>
            ) : (
              <Button size="lg" onClick={() => setConfirming(true)}>
                Finish the test
              </Button>
            )}
          </div>
        </div>
      </fieldset>
    </div>
  );
}
