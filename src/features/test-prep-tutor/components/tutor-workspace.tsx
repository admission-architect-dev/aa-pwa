"use client";

import Link from "next/link";
import { type FormEvent, useId, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { EXAM_LIST, EXAMS, type ExamKey, sectionLabel } from "@/features/mock-engine/constants/engine.constants";

import { DIFFICULTIES, type Difficulty, MAX_ASK_LENGTH, MAX_FOCUS_LENGTH, MAX_PRACTICE_QUESTIONS, TUTOR_SECTIONS, type TutorAllowance, tutorLimitMessage, WRITING_SECTIONS } from "../constants/tutor.constants";
import { tutorAsk, tutorPractice } from "../server/actions";
import type { TutorQuestion } from "../server/tutor";
import { formatPakistanTime12 } from "@/lib/time/format-date";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export function AllowanceNote({ allowance }: { allowance: TutorAllowance }) {
  const left = Math.max(allowance.limit - allowance.used, 0);
  return (
    <p className="rounded-lg bg-brand-soft px-4 py-3 text-sm" aria-live="polite">
      {left === 0 ? (
        tutorLimitMessage({ ...allowance, premiumForSale: false })
      ) : (
        <>
          <strong>{left} of {allowance.limit}</strong> tutor uses left today{allowance.premium ? " (premium)" : ""}. Resets at {formatPakistanTime12(new Date(allowance.resetsAt))}.
        </>
      )}
      {allowance.premium || !allowance.premiumForSale ? null : (
        <>
          {" "}
          <Link href="/payments" className="font-semibold">Get more with premium</Link>
        </>
      )}
    </p>
  );
}

function Explanation({ text }: { text: string }) {
  return <p className="mt-2 whitespace-pre-wrap text-ink">{text}</p>;
}

function sameNumber(a: string, b: string): boolean {
  const clean = (value: string) => value.replace(/[,\s]/g, "");
  const x = Number(clean(a));
  const y = Number(clean(b));
  return Number.isFinite(x) && Number.isFinite(y) ? Math.abs(x - y) < 1e-9 : clean(a).toLowerCase() === clean(b).toLowerCase();
}

function PracticeQuestion({ question, number }: { question: TutorQuestion; number: number }) {
  const name = useId();
  const [choice, setChoice] = useState("");
  const [checked, setChecked] = useState(false);

  if (question.kind === "writing") {
    return (
      <li className="rounded-card border border-line bg-surface p-5">
        {question.passage ? <p className="mb-3 whitespace-pre-wrap rounded-lg bg-canvas p-3 text-sm">{question.passage}</p> : null}
        <p className="whitespace-pre-wrap font-semibold">{question.stem}</p>
        <label className={`${LABEL_CLASS} mt-4`}>
          Your plan or draft (not saved)
          <textarea rows={8} className={`${inputClassName()} py-2`} />
        </label>
        <div className="mt-3">
          {checked ? <Explanation text={question.explanation} /> : <Button variant="secondary" onClick={() => setChecked(true)}>Show planning tips</Button>}
        </div>
      </li>
    );
  }

  const correct = question.kind === "multiple_choice" ? choice === question.answer : sameNumber(choice, question.answer);
  return (
    <li className="rounded-card border border-line bg-surface p-5">
      {question.passage ? <p className="mb-3 whitespace-pre-wrap rounded-lg bg-canvas p-3 text-sm">{question.passage}</p> : null}
      <fieldset>
        <legend className="whitespace-pre-wrap font-semibold">
          <span className="text-ink-muted">Question {number}. </span>
          {question.stem}
        </legend>
        {question.kind === "multiple_choice" ? (
          <div className="mt-3 flex flex-col gap-2">
            {question.options.map((option, index) => {
              const letter = LETTERS[index]!;
              return (
                <label key={letter} className="flex items-start gap-3 rounded-lg border border-line px-3 py-2 has-[:checked]:border-brand">
                  <input type="radio" name={name} value={letter} checked={choice === letter} disabled={checked} onChange={() => setChoice(letter)} className="mt-1" />
                  <span><span className="font-semibold">{letter}.</span> {option}</span>
                </label>
              );
            })}
          </div>
        ) : (
          <label className={`${LABEL_CLASS} mt-3 max-w-xs`}>
            Your answer
            <input value={choice} onChange={(event) => setChoice(event.target.value)} disabled={checked} inputMode="decimal" className={inputClassName()} />
          </label>
        )}
      </fieldset>
      <div className="mt-3">
        {checked ? (
          <div role="status">
            <p className={correct ? "font-semibold text-success" : "font-semibold text-danger"}>
              {correct ? "Correct." : `Not quite. The answer is ${question.answer}.`}
            </p>
            <Explanation text={question.explanation} />
            {question.skill ? <p className="mt-2 text-sm text-ink-muted">Skill: {question.skill}</p> : null}
          </div>
        ) : (
          <Button variant="secondary" disabled={!choice.trim()} onClick={() => setChecked(true)}>Check answer</Button>
        )}
      </div>
    </li>
  );
}

/** An exam and section chosen by the link that opened the page. */
export type TutorStart = { exam: ExamKey; section: string };

function PracticeSet({ start, onAllowance }: { start: TutorStart; onAllowance: (allowance: TutorAllowance) => void }) {
  const [exam, setExam] = useState<ExamKey>(start.exam);
  const [section, setSection] = useState<string>(start.section);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [count, setCount] = useState(3);
  const [focus, setFocus] = useState("");
  const [questions, setQuestions] = useState<TutorQuestion[] | null>(null);
  const [setNumber, setSetNumber] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const writing = WRITING_SECTIONS.has(section);

  function changeExam(next: ExamKey) {
    setExam(next);
    setSection(TUTOR_SECTIONS[next][0] as string);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await tutorPractice({ exam, section, difficulty, count, focus });
      if (!result.ok) return setError(result.error.message);
      setQuestions(result.data.questions);
      setSetNumber((value) => value + 1);
      onAllowance(result.data.allowance);
    });
  }

  return (
    <section aria-labelledby="practice" className="flex flex-col gap-4">
      <h2 id="practice" className="text-xl font-bold tracking-tight">Practice questions</h2>
      <form onSubmit={submit} className="grid gap-4 rounded-card border border-line bg-surface p-5 sm:grid-cols-2">
        <label className={LABEL_CLASS}>
          Exam
          <select value={exam} onChange={(event) => changeExam(event.target.value as ExamKey)} className={inputClassName()}>
            {EXAM_LIST.map((key) => <option key={key} value={key}>{EXAMS[key].label}</option>)}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Section
          <select value={section} onChange={(event) => setSection(event.target.value)} className={inputClassName()}>
            {(TUTOR_SECTIONS[exam] as readonly string[]).map((key) => <option key={key} value={key}>{sectionLabel(exam, key)}</option>)}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Difficulty
          <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)} className={inputClassName()}>
            {Object.entries(DIFFICULTIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        {writing ? (
          <p className="self-end text-sm text-ink-muted">You&apos;ll get one writing task with planning tips.</p>
        ) : (
          <label className={LABEL_CLASS}>
            Number of questions
            <select value={count} onChange={(event) => setCount(Number(event.target.value))} className={inputClassName()}>
              {Array.from({ length: MAX_PRACTICE_QUESTIONS }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
        )}
        <label className={`${LABEL_CLASS} sm:col-span-2`}>
          Topic (optional)
          <input value={focus} onChange={(event) => setFocus(event.target.value)} maxLength={MAX_FOCUS_LENGTH} placeholder="For example: probability, sentence completion, climate change" className={inputClassName()} />
        </label>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={pending}>{pending ? "Writing your questions…" : "Get practice questions"}</Button>
        </div>
      </form>
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {questions ? (
        <ol key={setNumber} className="flex flex-col gap-4">
          {questions.map((question, index) => <PracticeQuestion key={index} question={question} number={index + 1} />)}
        </ol>
      ) : null}
    </section>
  );
}

function AskTutor({ start, onAllowance }: { start: TutorStart; onAllowance: (allowance: TutorAllowance) => void }) {
  const [exam, setExam] = useState<ExamKey>(start.exam);
  const [question, setQuestion] = useState("");
  const [reply, setReply] = useState<{ question: string; answer: string; followUps: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function ask(text: string) {
    setError(null);
    startTransition(async () => {
      const result = await tutorAsk({ exam, question: text });
      if (!result.ok) return setError(result.error.message);
      setReply({ question: text, answer: result.data.answer, followUps: result.data.followUps });
      setQuestion("");
      onAllowance(result.data.allowance);
    });
  }

  return (
    <section aria-labelledby="ask" className="flex flex-col gap-4">
      <h2 id="ask" className="text-xl font-bold tracking-tight">Ask the tutor</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (question.trim().length >= 3) ask(question.trim());
        }}
        className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5"
      >
        <label className={`${LABEL_CLASS} max-w-xs`}>
          Exam
          <select value={exam} onChange={(event) => setExam(event.target.value as ExamKey)} className={inputClassName()}>
            {EXAM_LIST.map((key) => <option key={key} value={key}>{EXAMS[key].label}</option>)}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Your question
          <textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={4} maxLength={MAX_ASK_LENGTH} placeholder="For example: How should I approach GRE text completion questions?" className={`${inputClassName()} py-2`} />
        </label>
        <p className="text-sm text-ink-muted">Don&apos;t include personal details. Your question goes to our AI provider and isn&apos;t saved.</p>
        <div>
          <Button type="submit" disabled={pending || question.trim().length < 3}>{pending ? "Thinking…" : "Ask"}</Button>
        </div>
      </form>
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {reply ? (
        <div className="rounded-card border border-line bg-surface p-5" aria-live="polite">
          <p className="font-semibold">{reply.question}</p>
          <Explanation text={reply.answer} />
          {reply.followUps.length > 0 ? (
            <div className="mt-4">
              <p className="text-sm font-semibold text-ink-muted">Ask next</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {reply.followUps.map((followUp) => (
                  <li key={followUp}>
                    <Button variant="secondary" disabled={pending} onClick={() => ask(followUp)}>{followUp}</Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** KB-09: the student's AI tutor. Nothing here is saved; answers are AI practice. */
export function TutorWorkspace({ initialAllowance, start }: { initialAllowance: TutorAllowance; start: TutorStart }) {
  const [allowance, setAllowance] = useState(initialAllowance);
  return (
    <div className="mt-6 flex flex-col gap-10">
      <AllowanceNote allowance={allowance} />
      <PracticeSet start={start} onAllowance={setAllowance} />
      <AskTutor start={start} onAllowance={setAllowance} />
      <p className="text-sm text-ink-muted">
        The tutor is AI: questions are original practice, not real exam questions, and answers can contain mistakes. Check important points with your teacher or a counsellor. Timed practice tests appear on the <Link href="/mock-tests">Practice tests</Link> page.
      </p>
    </div>
  );
}
