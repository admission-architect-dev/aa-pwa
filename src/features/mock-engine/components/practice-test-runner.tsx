"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import clsx from "clsx";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import type { CandidateStimulus } from "../server/attempts";
import { BarChart } from "./bar-chart";
import { DataTable } from "./data-table";
import { ListeningPlayer } from "./listening-player";
import { type AnswerValue, QuestionField } from "./question-field";
import { useListening } from "./use-listening";
import { formatRemaining, type RunningView, useTestSession } from "./use-test-session";

type Question = RunningView["current"]["questions"][number];
/** What is on screen together: a recording, passage or data with its questions, or one question by itself. */
type Group = { label: string; stimulus: CandidateStimulus | null; questions: Question[] };

const GROUP_NAMES: Record<string, string> = { listening: "Part", reading: "Passage", writing: "Task" };

function groupsOf(view: RunningView): Group[] {
  const { current } = view;
  const stimuli = new Map(current.stimuli.map((stimulus) => [stimulus.id, stimulus]));
  const groups: Group[] = [];
  for (const question of current.questions) {
    const stimulus = question.stimulusId ? (stimuli.get(question.stimulusId) ?? null) : null;
    const last = groups.at(-1);
    if (question.type !== "essay" && stimulus && last?.stimulus === stimulus) last.questions.push(question);
    else groups.push({ label: "", stimulus, questions: [question] });
  }
  const name = view.exam === "IELTS" ? GROUP_NAMES[current.key] : undefined;
  return groups.map((group, index) => {
    const [first, last] = [group.questions[0], group.questions.at(-1)];
    const label = name ? `${name} ${index + 1}` : first?.type === "essay" ? current.title : group.questions.length > 1 ? `Questions ${first?.number}–${last?.number}` : `Question ${first?.number}`;
    return { ...group, label };
  });
}

/** The numbers one question covers, and whether each has an answer. */
function numbersOf(question: Question, value: AnswerValue | undefined): { number: number; answered: boolean }[] {
  const filled = (index: number) => {
    if (!Array.isArray(value)) return Boolean(value?.trim());
    if (question.type === "matching") return Boolean(value[index]?.trim());
    // An essay with a choice of titles is [title, text]: choosing a title isn't an answer yet.
    if (question.type === "essay") return Boolean(value[1]?.trim());
    return question.type === "blanks" ? question.prompts.every((_, row) => value[row]) : value.length > 0;
  };
  return Array.from({ length: question.count }, (_, index) => ({ number: question.number + index, answered: filled(index) }));
}

/** Longer than this, a phone shows the text and the questions one at a time. */
const LONG_TEXT = 500;
const lengthOf = (stimulus: CandidateStimulus | null) => stimulus?.paragraphs.reduce((sum, paragraph) => sum + paragraph.length, 0) ?? 0;

/** Paragraphs lettered in the text ("A  The first…") show their letter in bold. */
function Paragraph({ text }: { text: string }) {
  const [, letter, rest] = /^([A-Z])\s{2,}([\s\S]*)$/.exec(text) ?? [];
  return <p className="mt-3 leading-7">{letter ? <><strong className="mr-2">{letter}</strong>{rest}</> : text}</p>;
}

const PANE = "lg:h-[calc(100dvh-18rem)] lg:min-h-96 lg:overflow-y-auto";

/**
 * An uploaded practice test, laid out like a computer test: the passage, recording
 * or data beside its questions, the time left always on screen, and a row of
 * question numbers that shows what's answered. On a phone, a long passage and its
 * questions take turns on the screen; anything shorter stays above its question.
 */
export function PracticeTestRunner({ view }: { view: RunningView }) {
  const current = view.current;
  const { answers, change, onPaste, status, error, finish, finishing, remaining } = useTestSession(view, { blockPaste: true });
  const [groups] = useState(() => groupsOf(view));
  const listening = useListening(view.attemptId, current.stimuli);
  const [active, setActive] = useState(0);
  const [here, setHere] = useState(current.questions[0]?.number ?? 1);
  const [pane, setPane] = useState<"source" | "questions">("source");
  const [listOpen, setListOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pasted, setPasted] = useState(false);

  const isWriting = current.questions.every((question) => question.type === "essay");
  const group = groups[active] ?? groups[0];
  const numbers = groups.map((item) => item.questions.flatMap((question) => numbersOf(question, answers[question.id])));
  const all = numbers.flat();
  const answeredCount = all.filter((item) => item.answered).length;
  const left = all.length - answeredCount;
  const named = view.exam === "IELTS";
  const noun = isWriting ? (named ? "task" : "essay") : "question";
  const long = !isWriting && lengthOf(group?.stimulus ?? null) > LONG_TEXT;
  const hasSource = isWriting || Boolean(group?.stimulus);
  const track = group?.stimulus ? listening.tracks[group.stimulus.id] : undefined;
  const unheard = current.stimuli.filter(({ id }) => listening.tracks[id]?.state === "ready").length;
  /** Short sections (some last 4.5 minutes) turn red for the last minute only. */
  const lowTime = current.minutes > 15 ? 5 * 60_000 : 60_000;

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
      setPane("source");
    });
    document.getElementById("test-panes")?.scrollIntoView({ block: "start" });
  }

  if (!group) return null;
  return (
    <div className="mt-4">
      <div className="sticky top-[3.8rem] z-20 -mx-4 border-y border-line bg-surface px-4 py-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-card lg:border lg:px-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="font-bold">{current.title}</p>
          <p role="timer" aria-live="off" className={clsx("text-lg font-bold tabular-nums", remaining < lowTime && "text-danger")}>{formatRemaining(remaining)} left</p>
          <p className="w-full text-sm text-ink-muted sm:w-auto" aria-live="polite">
            {status === "saved" ? "All answers saved" : status === "saving" ? "Saving…" : "Offline: your answers are kept on this device. Reconnect before the time runs out so they count."}
          </p>
        </div>
        <div className="mt-2 flex gap-2 lg:hidden">
          {!long ? null : (
            <div role="group" aria-label="Show" className="flex flex-1 rounded-control border border-line-strong p-0.5">
              {(["source", "questions"] as const).map((key) => (
                <button key={key} type="button" aria-pressed={pane === key} onClick={() => setPane(key)} className={clsx("min-h-11 flex-1 rounded-control px-2 text-sm font-bold", pane === key ? "bg-brand text-on-brand" : "text-brand")}>
                  {key === "source" ? (named ? group.label : "Text") : group.questions.length > 1 ? "Questions" : "Question"}
                </button>
              ))}
            </div>
          )}
          <button type="button" aria-expanded={listOpen} aria-controls="question-numbers" onClick={() => setListOpen(!listOpen)} className="min-h-11 rounded-control border border-line-strong px-3 text-sm font-bold text-brand">
            {answeredCount} of {all.length} done
          </button>
        </div>
        <nav id="question-numbers" aria-label={isWriting ? "Tasks" : "Question numbers"} className={clsx("mt-2 max-h-[50dvh] flex-wrap gap-y-2", named ? "gap-x-5" : "gap-x-1", " overflow-y-auto p-0.5 lg:flex", listOpen ? "flex" : "hidden")}>
          {groups.map((item, groupIndex) => (
            <div key={item.label} className="flex flex-wrap items-center gap-1">
              {isWriting || !named ? null : <span className="mr-1 w-full text-sm font-semibold text-ink-muted lg:w-auto">{item.label}</span>}
              {numbers[groupIndex]?.map(({ number, answered }) => (
                <button
                  key={number}
                  type="button"
                  aria-label={`${isWriting ? item.label : `Question ${number}`}, ${answered ? "answered" : "not answered"}`}
                  aria-current={here === number ? "true" : undefined}
                  onClick={() => jump(groupIndex, number)}
                  className={clsx(
                    "inline-flex min-w-11 items-center justify-center rounded-md border text-sm font-bold tabular-nums max-lg:min-h-11 lg:h-7 lg:min-w-7 lg:px-1",
                    answered ? "border-brand bg-brand text-on-brand" : "border-field-line bg-surface text-ink",
                    here === number && "outline-3 outline-offset-1 outline-accent",
                    isWriting && "px-3! lg:h-9",
                  )}
                >
                  {isWriting ? `${item.label}${answered ? " ✓" : ""}` : number}
                </button>
              ))}
            </div>
          ))}
        </nav>
      </div>
      {error ? <div className="mt-4"><FormAlert tone="error">{error}</FormAlert></div> : null}

      <div id="test-panes" className={clsx("mt-4 grid scroll-mt-60 gap-4", hasSource ? "lg:grid-cols-2" : "max-w-3xl")}>
        {hasSource ? (
          <section key={`source-${active}`} aria-label={isWriting ? group.label : `${group.label}: ${track ? "recording" : "text and data"}`} tabIndex={0} className={clsx("rounded-card border border-line bg-surface p-4 sm:p-5", PANE, long && pane !== "source" && "max-lg:hidden")}>
            <p className="text-sm font-bold text-ink-muted">{group.label}</p>
            {isWriting ? (
              <EssayTask question={group.questions[0]!} value={answers[group.questions[0]!.id]} onChange={(next) => change(group.questions[0]!.id, next)} />
            ) : group.stimulus?.title && !group.stimulus.table ? (
              <h2 className="mt-1 text-xl font-bold">{group.stimulus.title.replace(/^Part \d+: /, "")}</h2>
            ) : null}
            {group.stimulus?.paragraphs.map((paragraph, index) => <Paragraph key={index} text={paragraph} />)}
            {group.stimulus?.table ? <DataTable title={group.stimulus.title} table={group.stimulus.table} /> : null}
            {group.stimulus?.chart ? <BarChart chart={group.stimulus.chart} /> : null}
            {group.stimulus && track ? <ListeningPlayer stimulus={group.stimulus} track={track} busy={listening.activeId !== null && listening.activeId !== group.stimulus.id} onPlay={() => listening.play(group.stimulus!.id)} /> : null}
            {long ? <div className="mt-6 lg:hidden"><Button onClick={() => jump(active, numbers[active]?.[0]?.number ?? 1)}>Go to the {group.questions.length > 1 ? "questions" : "question"}</Button></div> : null}
          </section>
        ) : null}

        <section key={`questions-${active}`} aria-label={isWriting ? `Your answer to ${group.label}` : `Questions for ${group.label}`} tabIndex={0} className={clsx("rounded-card border border-line bg-surface p-4 sm:p-5", hasSource && PANE, long && pane !== "questions" && "max-lg:hidden")}>
          <ol className="flex flex-col divide-y divide-line">
            {group.questions.map((question) => {
              const stemId = `stem-${question.id}`;
              const range = question.count > 1 ? `Questions ${question.number}–${question.number + question.count - 1}` : null;
              const value = answers[question.id];
              return (
                <li key={question.id} id={question.count === 1 ? `question-${question.number}` : undefined} onFocusCapture={question.count === 1 ? () => setHere(question.number) : undefined} className="py-5 first:pt-0 last:pb-0">
                  {question.heading ? (
                    <div className="mb-4 rounded-lg bg-canvas px-4 py-3 font-semibold">
                      <p className="whitespace-pre-line">{question.heading}</p>
                      {question.type === "matching" && question.count === 1 ? <ul aria-label="Choices" className="mt-2 font-normal">{question.options.map((option) => <li key={option} className="py-0.5">{option}</li>)}</ul> : null}
                    </div>
                  ) : null}
                  <p id={stemId} className={isWriting ? "sr-only" : "font-medium whitespace-pre-line"}>
                    {isWriting ? `Your answer to ${group.label}` : <><span className="mr-2 font-bold">{range ?? question.number}</span>{range ? <br /> : null}{question.stem}</>}
                  </p>
                  <div role="group" aria-labelledby={stemId} className="mt-3">
                    {question.type === "matching" && question.count > 1 ? (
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
          {groups.length > 1 ? (
          <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-4">
            {groups[active - 1] ? <Button variant="secondary" onClick={() => openGroup(active - 1)}>{named ? `Back to ${groups[active - 1]?.label}` : "Back"}</Button> : null}
            {groups[active + 1] ? <Button variant={named ? "secondary" : "primary"} onClick={() => openGroup(active + 1)}>{named ? `Go to ${groups[active + 1]?.label}` : "Next question"}</Button> : null}
          </div>
          ) : null}
        </section>
      </div>

      <div className="mt-6">
        {confirming ? (
          <div role="alertdialog" aria-labelledby="finish-title" className="rounded-card border border-line-strong bg-surface p-4">
            <p id="finish-title" className="font-bold">{current.isLast ? "Submit your test?" : `Finish ${current.title}?`}</p>
            <p className="mt-1">
              {unheard > 0 ? `You haven't played ${unheard} of the recordings. ` : ""}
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
            <Button variant={named || !groups[active + 1] ? "primary" : "secondary"} onClick={() => setConfirming(true)}>{current.isLast ? "Submit test" : `Finish ${current.title}`}</Button>
            <p className="text-sm text-ink-muted">{current.isLast ? "When the time runs out, your answers are sent in for you." : "When the time runs out, your answers are sent in and the next section starts."}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/** An essay's task: one question, or a choice of titles. */
function EssayTask({ question, value, onChange }: { question: Question; value: AnswerValue | undefined; onChange: (value: string[]) => void }) {
  if (question.options.length === 0) return <p className="mt-2 leading-7 whitespace-pre-line">{question.stem}</p>;
  const [title = "", text = ""] = Array.isArray(value) ? value : [];
  return (
    <fieldset className="mt-2">
      <legend className="text-lg font-bold">{question.stem}</legend>
      <div className="mt-2 flex flex-col gap-1">
        {question.options.map((option) => (
          <label key={option} className="flex min-h-11 items-start gap-3 rounded-lg py-2">
            <input type="radio" name={`title-${question.id}`} checked={title === option} onChange={() => onChange([option, text])} className="mt-1.5 shrink-0" />
            <span className="leading-7">{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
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
