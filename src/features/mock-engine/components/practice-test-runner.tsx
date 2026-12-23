"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import clsx from "clsx";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import type { CandidateStimulus } from "../server/attempts";
import { DataTable } from "./data-table";
import { type AnswerValue, QuestionField } from "./question-field";
import { formatRemaining, type RunningView, useTestSession } from "./use-test-session";

type Question = RunningView["current"]["questions"][number];
/** What is on screen together: a passage and its questions, or one Writing task. */
type Group = { label: string; stimulus: CandidateStimulus | null; questions: Question[] };

function groupsOf(current: RunningView["current"]): Group[] {
  const stimuli = new Map(current.stimuli.map((stimulus) => [stimulus.id, stimulus]));
  const groups: Group[] = [];
  for (const question of current.questions) {
    const stimulus = question.stimulusId ? (stimuli.get(question.stimulusId) ?? null) : null;
    const last = groups.at(-1);
    if (question.type !== "essay" && last && last.stimulus === stimulus) last.questions.push(question);
    else groups.push({ label: `${question.type === "essay" ? "Task" : "Passage"} ${groups.length + 1}`, stimulus, questions: [question] });
  }
  return groups;
}

/** The numbers one question covers, and whether each has an answer. */
function numbersOf(question: Question, value: AnswerValue | undefined): { number: number; answered: boolean }[] {
  return Array.from({ length: question.count }, (_, index) => ({
    number: question.number + index,
    answered: Array.isArray(value) ? Boolean(value[index]?.trim()) : question.count === 1 && Boolean(value?.trim()),
  }));
}

/** Paragraphs lettered in the text ("A  The first…") show their letter in bold. */
function Paragraph({ text }: { text: string }) {
  const [, letter, rest] = /^([A-Z])\s{2,}([\s\S]*)$/.exec(text) ?? [];
  return <p className="mt-3 leading-7">{letter ? <><strong className="mr-2">{letter}</strong>{rest}</> : text}</p>;
}

const PANE = "lg:h-[calc(100dvh-18rem)] lg:min-h-96 lg:overflow-y-auto";

/**
 * The beta IELTS test (Reading and Writing), laid out like the computer test: the
 * passage and its questions side by side, the time left always on screen, and a
 * row of question numbers that shows what's answered. On a phone, the passage and
 * the questions take turns on the screen.
 */
export function PracticeTestRunner({ view }: { view: RunningView }) {
  const current = view.current;
  const { answers, change, onPaste, status, error, finish, finishing, remaining } = useTestSession(view, { blockPaste: true });
  const [groups] = useState(() => groupsOf(current));
  const [active, setActive] = useState(0);
  const [here, setHere] = useState(1);
  const [pane, setPane] = useState<"source" | "questions">(current.key === "reading" ? "source" : "questions");
  const [listOpen, setListOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pasted, setPasted] = useState(false);

  const isWriting = current.questions.every((question) => question.type === "essay");
  const group = groups[active] ?? groups[0];
  const numbers = groups.map((item) => item.questions.flatMap((question) => numbersOf(question, answers[question.id])));
  const all = numbers.flat();
  const answeredCount = all.filter((item) => item.answered).length;
  const left = all.length - answeredCount;
  const noun = isWriting ? "task" : "question";

  function jump(groupIndex: number, number: number) {
    // Rendered first, so the question is on the page to scroll to.
    flushSync(() => {
      setActive(groupIndex);
      setHere(number);
      setPane("questions");
      setListOpen(false);
    });
    const target = document.getElementById(`question-${number}`);
    const paneBox = target?.closest("section");
    if (target && paneBox && getComputedStyle(paneBox).overflowY === "auto") {
      // On a computer only the questions side scrolls, so the passage stays in full view beside it.
      document.getElementById("test-panes")?.scrollIntoView({ block: "start" });
      paneBox.scrollTop += target.getBoundingClientRect().top - paneBox.getBoundingClientRect().top - paneBox.clientHeight / 4;
    } else {
      target?.scrollIntoView({ block: "center" });
    }
    target?.querySelector<HTMLElement>("input, select, textarea")?.focus({ preventScroll: true });
  }

  function openGroup(index: number) {
    flushSync(() => {
      setActive(index);
      setHere(numbers[index]?.[0]?.number ?? 1);
      setPane(isWriting ? "questions" : "source");
    });
    document.getElementById("test-panes")?.scrollIntoView({ block: "start" });
  }

  if (!group) return null;
  return (
    <div className="mt-4">
      <div className="sticky top-[3.8rem] z-20 -mx-4 border-y border-line bg-surface px-4 py-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-card lg:border lg:px-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="font-bold">{current.title}</p>
          <p role="timer" aria-live="off" className={clsx("text-lg font-bold tabular-nums", remaining < 5 * 60_000 && "text-danger")}>{formatRemaining(remaining)} left</p>
          <p className="w-full text-sm text-ink-muted sm:w-auto" aria-live="polite">
            {status === "saved" ? "All answers saved" : status === "saving" ? "Saving…" : "Offline: your answers are kept on this device. Reconnect before the time runs out so they count."}
          </p>
        </div>
        <div className="mt-2 flex gap-2 lg:hidden">
          {isWriting ? null : (
            <div role="group" aria-label="Show" className="flex flex-1 rounded-control border border-line-strong p-0.5">
              {(["source", "questions"] as const).map((key) => (
                <button key={key} type="button" aria-pressed={pane === key} onClick={() => setPane(key)} className={clsx("min-h-11 flex-1 rounded-control px-2 text-sm font-bold", pane === key ? "bg-brand text-on-brand" : "text-brand")}>
                  {key === "source" ? group.label : "Questions"}
                </button>
              ))}
            </div>
          )}
          <button type="button" aria-expanded={listOpen} aria-controls="question-numbers" onClick={() => setListOpen(!listOpen)} className="min-h-11 rounded-control border border-line-strong px-3 text-sm font-bold text-brand">
            {answeredCount} of {all.length} done
          </button>
        </div>
        <nav id="question-numbers" aria-label={isWriting ? "Tasks" : "Question numbers"} className={clsx("mt-2 max-h-[50dvh] flex-wrap gap-x-5 gap-y-2 overflow-y-auto p-0.5 lg:flex", listOpen ? "flex" : "hidden")}>
          {groups.map((item, groupIndex) => (
            <div key={item.label} className="flex flex-wrap items-center gap-1">
              {isWriting ? null : <span className="mr-1 w-full text-sm font-semibold text-ink-muted lg:w-auto">{item.label}</span>}
              {numbers[groupIndex]?.map(({ number, answered }) => (
                <button
                  key={number}
                  type="button"
                  aria-label={`${isWriting ? "Task" : "Question"} ${number}, ${answered ? "answered" : "not answered"}`}
                  aria-current={here === number ? "true" : undefined}
                  onClick={() => jump(groupIndex, number)}
                  className={clsx(
                    "inline-flex min-w-11 items-center justify-center rounded-md border text-sm font-bold tabular-nums max-lg:min-h-11 lg:h-7 lg:min-w-7 lg:px-1",
                    answered ? "border-brand bg-brand text-on-brand" : "border-field-line bg-surface text-ink",
                    here === number && "outline-3 outline-offset-1 outline-accent",
                    isWriting && "px-3! lg:h-9",
                  )}
                >
                  {isWriting ? `Task ${number}${answered ? " ✓" : ""}` : number}
                </button>
              ))}
            </div>
          ))}
        </nav>
      </div>
      {error ? <div className="mt-4"><FormAlert tone="error">{error}</FormAlert></div> : null}

      <div id="test-panes" className="mt-4 grid scroll-mt-60 gap-4 lg:grid-cols-2">
        <section key={`source-${active}`} aria-label={group.label} tabIndex={0} className={clsx("rounded-card border border-line bg-surface p-4 sm:p-5", PANE, !isWriting && pane !== "source" && "max-lg:hidden")}>
          <p className="text-sm font-bold text-ink-muted">{group.label}</p>
          {isWriting ? (
            <p className="mt-2 leading-7 whitespace-pre-line">{group.questions[0]?.stem}</p>
          ) : (
            <h2 className="mt-1 text-xl font-bold">{group.stimulus?.title}</h2>
          )}
          {group.stimulus?.paragraphs.map((paragraph, index) => <Paragraph key={index} text={paragraph} />)}
          {group.stimulus?.table ? <DataTable title={group.stimulus.title} table={group.stimulus.table} /> : null}
          {isWriting ? null : <div className="mt-6 lg:hidden"><Button onClick={() => jump(active, numbers[active]?.[0]?.number ?? 1)}>Go to the questions</Button></div>}
        </section>

        <section key={`questions-${active}`} aria-label={isWriting ? `Your answer to ${group.label}` : `Questions for ${group.label}`} tabIndex={0} className={clsx("rounded-card border border-line bg-surface p-4 sm:p-5", PANE, !isWriting && pane !== "questions" && "max-lg:hidden")}>
          <ol className="flex flex-col divide-y divide-line">
            {group.questions.map((question) => {
              const stemId = `stem-${question.id}`;
              const range = question.count > 1 ? `Questions ${question.number}–${question.number + question.count - 1}` : null;
              const value = answers[question.id];
              return (
                <li key={question.id} id={question.count === 1 ? `question-${question.number}` : undefined} onFocusCapture={question.count === 1 ? () => setHere(question.number) : undefined} className="py-5 first:pt-0 last:pb-0">
                  <p id={stemId} className={isWriting ? "sr-only" : "font-medium whitespace-pre-line"}>
                    {isWriting ? `Your answer to ${group.label}` : <><span className="mr-2 font-bold">{range ?? question.number}</span>{range ? <br /> : null}{question.stem}</>}
                  </p>
                  <div role="group" aria-labelledby={stemId} className="mt-3">
                    {question.type === "matching" ? (
                      <MatchingField question={question} value={Array.isArray(value) ? value : []} onChange={(next) => change(question.id, next)} onHere={setHere} />
                    ) : (
                      <QuestionField
                        question={question}
                        value={value}
                        onChange={(next) => change(question.id, next)}
                        onPaste={(event) => {
                          onPaste(event);
                          setPasted(true);
                        }}
                        examLike
                      />
                    )}
                    {isWriting && pasted ? <p role="status" className="mt-1 text-sm font-semibold text-warning">Pasting is turned off in this test. Please type your answer.</p> : null}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-4">
            {groups[active - 1] ? <Button variant="secondary" onClick={() => openGroup(active - 1)}>Back to {groups[active - 1]?.label}</Button> : null}
            {groups[active + 1] ? <Button variant="secondary" onClick={() => openGroup(active + 1)}>Go to {groups[active + 1]?.label}</Button> : null}
          </div>
        </section>
      </div>

      <div className="mt-6">
        {confirming ? (
          <div role="alertdialog" aria-labelledby="finish-title" className="rounded-card border border-line-strong bg-surface p-4">
            <p id="finish-title" className="font-bold">{current.isLast ? "Submit your test?" : `Finish ${current.title}?`}</p>
            <p className="mt-1">
              {left > 0 ? `${left} ${noun}${left === 1 ? " has" : "s have"} no answer. ` : ""}
              {current.isLast ? "You can't change your answers after this." : `You can't come back to ${current.title}, and the next section's clock starts straight away.`}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={finish} disabled={finishing}>{finishing ? "Finishing…" : current.isLast ? "Yes, submit" : "Yes, finish"}</Button>
              <Button variant="secondary" onClick={() => setConfirming(false)} disabled={finishing}>Keep working</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => setConfirming(true)}>{current.isLast ? "Submit test" : `Finish ${current.title}`}</Button>
            <p className="text-sm text-ink-muted">{current.isLast ? "When the time runs out, your answers are sent in for you." : "When the time runs out, your answers are sent in and the next section starts."}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** One numbered choice for each prompt. */
function MatchingField({ question, value, onChange, onHere }: { question: Question; value: string[]; onChange: (value: string[]) => void; onHere: (number: number) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <ul aria-label="Choices" className="rounded-lg bg-canvas px-4 py-3 text-[0.9375rem]">
        {question.options.map((option) => <li key={option} className="py-0.5">{option}</li>)}
      </ul>
      {question.prompts.map((prompt, index) => {
        const number = question.number + index;
        return (
          <label key={prompt} id={`question-${number}`} onFocusCapture={() => onHere(number)} className="flex flex-col gap-1.5">
            <span className="font-medium"><span className="mr-2 font-bold">{number}</span>{prompt}</span>
            <select
              value={value[index] ?? ""}
              onChange={(event) => onChange(question.prompts.map((_, position) => (position === index ? event.target.value : (value[position] ?? ""))))}
              className={inputClassName()}
            >
              <option value="">Choose…</option>
              {question.options.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
        );
      })}
    </div>
  );
}
