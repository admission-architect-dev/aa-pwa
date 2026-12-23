"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useRef, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { ERROR_CLASS } from "@/components/forms/field-styles";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  MAX_QUIZ_PRIORITIES,
  MAX_QUIZ_RESULT_LENGTH,
  QUIZ_BUDGET_BANDS,
  QUIZ_ENGLISH_TESTS,
  QUIZ_INTERESTS,
  QUIZ_PRIORITIES,
  QUIZ_QUALIFICATIONS,
  QUIZ_SCHOLARSHIP_NEEDS,
  QUIZ_STARTS,
} from "@/features/profiles/constants/finder-quiz.constants";
import { addTestScore } from "@/features/profiles/server/actions";

import { COUNTRY_NAMES } from "../constants/university.constants";
import {
  answersFrom,
  QUIZ_QUESTIONS,
  QUIZ_STEPS,
  type QuizScreen,
  type QuizStep,
  rememberStep,
  saveThenLeave,
  screenAfter,
  screenBefore,
  stepForField,
  stepProblem,
  toggleAnyCountry,
  toggleCountry,
  toggleInterest,
  togglePriority,
} from "../quiz-flow";
import { saveFinderQuiz } from "../server/actions";
import type { FinderQuizView, QuizAnswers } from "../server/finder-quiz";
import { CostGuide } from "./cost-guide";

export const SAVE_FAILED = "We couldn't save that just now. Your answer is still here: check your connection and try again.";
const PROFILE_SCORES = "/profile#scores";

const OPTION =
  "flex min-h-13 cursor-pointer items-center gap-3 rounded-[14px] border border-line-strong bg-surface px-4 py-3 text-base font-semibold text-ink hover:border-brand has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand has-disabled:cursor-not-allowed has-disabled:opacity-60";

function Option({ type, name, label, hint, checked, disabled, onChange }: { type: "radio" | "checkbox"; name: string; label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: () => void }) {
  return (
    <label className={OPTION}>
      <input type={type} name={name} checked={checked} disabled={disabled} onChange={onChange} className="size-5 shrink-0 accent-brand" />
      <span>
        {label}
        {hint ? <span className="block text-sm font-normal text-ink-muted">{hint}</span> : null}
      </span>
    </label>
  );
}

const Options = ({ children }: { children: ReactNode }) => <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
const entries = <T extends Record<string, string>>(labels: T) => Object.entries(labels) as [keyof T & string, string][];

type FieldsProps = {
  step: QuizStep;
  answers: QuizAnswers;
  countries: readonly string[];
  /** The IELTS score already on the profile. */
  ielts: number | null;
  ieltsText: string;
  fieldError: string | null;
  onChange: (change: Partial<QuizAnswers>) => void;
  onIeltsText: (text: string) => void;
  onUpdateProfile: () => void;
};

/** One question's choices. Every label comes from finder-quiz.constants.ts. */
export function QuizFields({ step, answers, countries, ielts, ieltsText, fieldError, onChange, onIeltsText, onUpdateProfile }: FieldsProps) {
  switch (step) {
    case "qualification":
      return (
        <>
          <Options>
            {entries(QUIZ_QUALIFICATIONS).map(([key, label]) => (
              <Option key={key} type="radio" name="qualification" label={label} checked={answers.qualification === key} onChange={() => onChange({ qualification: key })} />
            ))}
          </Options>
          <TextField
            name="result"
            label="Your result (optional)"
            hint="Safe, Target and Reach ratings need a percentage, for example 78%. Letter grades, such as AAB, are fine too, but we can't rate courses from them yet."
            placeholder="78% or AAB"
            maxLength={MAX_QUIZ_RESULT_LENGTH}
            autoComplete="off"
            value={answers.result ?? ""}
            error={fieldError ?? undefined}
            onChange={(event) => onChange({ result: event.target.value })}
          />
        </>
      );
    case "interests":
      return (
        <Options>
          {entries(QUIZ_INTERESTS).map(([key, label]) => (
            <Option key={key} type="checkbox" name="interests" label={label} checked={answers.interests.includes(key)} onChange={() => onChange({ interests: toggleInterest(answers.interests, key) })} />
          ))}
        </Options>
      );
    case "budget":
      return (
        <Options>
          {entries(QUIZ_BUDGET_BANDS).map(([key, label]) => (
            <Option
              key={key}
              type="radio"
              name="budgetBand"
              label={label}
              hint={key === "dont_know" ? "That's fine. We'll show you typical tuition fees next." : undefined}
              checked={answers.budgetBand === key}
              onChange={() => onChange({ budgetBand: key })}
            />
          ))}
        </Options>
      );
    case "scholarship":
      return (
        <Options>
          {entries(QUIZ_SCHOLARSHIP_NEEDS).map(([key, label]) => (
            <Option key={key} type="radio" name="scholarshipNeed" label={label} checked={answers.scholarshipNeed === key} onChange={() => onChange({ scholarshipNeed: key })} />
          ))}
        </Options>
      );
    case "english":
      return (
        <>
          <Options>
            {entries(QUIZ_ENGLISH_TESTS).map(([key, label]) => (
              <Option key={key} type="radio" name="englishTest" label={label} checked={answers.englishTest === key} onChange={() => onChange({ englishTest: key })} />
            ))}
          </Options>
          {answers.englishTest !== "have_score" ? null : ielts !== null ? (
            <Card tone="mist" className="flex flex-col items-start gap-3 p-4">
              <p>
                Your profile has an overall IELTS score of <strong>{ielts}</strong>. We&apos;ll use that.
              </p>
              <Button variant="secondary" onClick={onUpdateProfile}>
                Save and update it on my profile
              </Button>
              <p className="text-sm text-ink-muted">Your answers are saved first, and you&apos;ll come back to this question.</p>
            </Card>
          ) : (
            <TextField
              name="ielts"
              label="Overall IELTS score (optional)"
              hint="We'll save it to your profile. Taken a different test? Leave this empty."
              inputMode="decimal"
              placeholder="6.5"
              autoComplete="off"
              maxLength={4}
              value={ieltsText}
              error={fieldError ?? undefined}
              onChange={(event) => onIeltsText(event.target.value)}
            />
          )}
        </>
      );
    case "countries":
      return (
        <Options>
          <Option type="checkbox" name="anyCountry" label="Any" checked={answers.anyCountry} onChange={() => onChange(toggleAnyCountry(answers))} />
          {countries.map((code) => (
            <Option key={code} type="checkbox" name="countries" label={COUNTRY_NAMES[code] ?? code} checked={answers.countries.includes(code)} onChange={() => onChange(toggleCountry(answers, code))} />
          ))}
        </Options>
      );
    case "priorities": {
      const full = answers.priorities.length >= MAX_QUIZ_PRIORITIES;
      return (
        <>
          <Options>
            {entries(QUIZ_PRIORITIES).map(([key, label]) => (
              <Option
                key={key}
                type="checkbox"
                name="priorities"
                label={label}
                hint={key === "placement_year" ? "We'll only show courses with a placement year." : undefined}
                checked={answers.priorities.includes(key)}
                disabled={full && !answers.priorities.includes(key)}
                onChange={() => onChange({ priorities: togglePriority(answers.priorities, key) })}
              />
            ))}
          </Options>
          <p role="status" className="min-h-5 text-sm text-ink-muted">
            {full ? `You've picked ${MAX_QUIZ_PRIORITIES}. Untick one to choose another.` : ""}
          </p>
        </>
      );
    }
    case "start":
      return (
        <Options>
          {entries(QUIZ_STARTS).map(([key, label]) => (
            <Option key={key} type="radio" name="preferredStart" label={label} checked={answers.preferredStart === key} onChange={() => onChange({ preferredStart: key })} />
          ))}
        </Options>
      );
  }
}

type FinderQuizProps = {
  quiz: FinderQuizView | null;
  countries: readonly string[];
  ielts: number | null;
  initialStep: QuizStep;
  onDone: (quiz: FinderQuizView) => void;
};

/** The quiz: one question per screen, saved after each one. */
export function FinderQuiz({ quiz, countries, ielts, initialStep, onDone }: FinderQuizProps) {
  const router = useRouter();
  const [screen, setScreen] = useState<QuizScreen>(initialStep);
  const [answers, setAnswers] = useState(() => answersFrom(quiz));
  const [ieltsText, setIeltsText] = useState("");
  const [addedIelts, setAddedIelts] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef<QuizScreen>(initialStep);

  const editing = Boolean(quiz?.completedAt);
  const step: QuizStep = screen === "costs" ? "budget" : screen;
  const number = QUIZ_STEPS.indexOf(step) + 1;
  const knownIelts = ielts ?? addedIelts;
  const before = screenBefore(screen, answers);
  const last = screenAfter(screen, answers) === null;

  // A new question: move focus to it, so keyboard and screen reader users start there.
  useEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    heading.current?.focus();
  }, [screen]);

  function clearMessages() {
    setProblem(null);
    setFieldError(null);
    setFailure(null);
  }

  function show(next: QuizScreen) {
    clearMessages();
    setScreen(next);
  }

  function change(next: Partial<QuizAnswers>) {
    clearMessages();
    setAnswers((current) => ({ ...current, ...next }));
  }

  /** Saves the answers (and a typed IELTS score). Returns the saved quiz, or null after showing what went wrong. */
  async function save(complete: boolean): Promise<FinderQuizView | null> {
    try {
      if (screen === "english" && answers.englishTest === "have_score" && knownIelts === null && ieltsText.trim()) {
        const score = await addTestScore({ exam: "IELTS", component: "overall", score: ieltsText.trim().replace(",", "."), takenOn: null });
        if (!score.ok) {
          setFieldError(score.error.details[0]?.message ?? score.error.message);
          return null;
        }
        setAddedIelts(Number(ieltsText.trim().replace(",", ".")));
      }
      // A finished quiz stays finished: edits are checked as a whole, like the last question.
      const result = await saveFinderQuiz({ answers, complete: complete || editing });
      if (result.ok) return result.data.quiz;
      const detail = result.error.details[0];
      const target = stepForField(detail?.field);
      if (target && target !== step) setScreen(target);
      setFailure(detail?.message ?? result.error.message);
    } catch {
      setFailure(SAVE_FAILED);
    }
    return null;
  }

  function submit(finish: boolean) {
    if (pending) return;
    clearMessages();
    const missing = screen === "costs" ? null : stepProblem(step, answers);
    if (missing) {
      setProblem(missing);
      return;
    }
    startTransition(async () => {
      const next = screenAfter(screen, answers);
      const saved = await save(finish || next === null);
      if (!saved) return;
      if (finish || next === null) onDone(saved);
      else show(next);
    });
  }

  function updateProfile() {
    if (pending) return;
    clearMessages();
    startTransition(async () => {
      await saveThenLeave({
        save: async () => (await save(false)) !== null,
        remember: () => rememberStep(window.sessionStorage, "english"),
        leave: () => router.push(PROFILE_SCORES),
      });
    });
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        submit(false);
      }}
      className="mx-auto flex w-full max-w-2xl flex-col gap-6 rounded-[22px] border border-line bg-surface p-5 sm:p-8"
    >
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-ink-muted">
          Question {number} of {QUIZ_STEPS.length}
        </p>
        <div role="progressbar" aria-label="Quiz progress" aria-valuemin={0} aria-valuemax={QUIZ_STEPS.length} aria-valuenow={number} aria-valuetext={`Question ${number} of ${QUIZ_STEPS.length}`} className="h-2 overflow-hidden rounded-full bg-brand-soft">
          <div className="h-full rounded-full bg-brand transition-[width] motion-reduce:transition-none" style={{ width: `${(number / QUIZ_STEPS.length) * 100}%` }} />
        </div>
      </div>

      <h2 id="quiz-question" ref={heading} tabIndex={-1} className="text-xl leading-snug font-extrabold text-brand outline-none sm:text-2xl">
        {screen === "costs" ? "What a year of tuition usually costs" : QUIZ_QUESTIONS[step]}
      </h2>

      {failure ? <FormAlert tone="error">{failure}</FormAlert> : null}

      {screen === "costs" ? (
        <CostGuide qualification={answers.qualification} />
      ) : (
        <fieldset aria-labelledby="quiz-question" aria-describedby={problem ? "quiz-problem" : undefined} className="flex min-w-0 flex-col gap-5">
          <QuizFields
            step={step}
            answers={answers}
            countries={countries}
            ielts={knownIelts}
            ieltsText={ieltsText}
            fieldError={fieldError}
            onChange={change}
            onIeltsText={(text) => {
              clearMessages();
              setIeltsText(text);
            }}
            onUpdateProfile={updateProfile}
          />
        </fieldset>
      )}
      {problem ? (
        <p id="quiz-problem" role="alert" className={ERROR_CLASS}>
          {problem}
        </p>
      ) : null}

      <div className={clsx("flex flex-wrap items-center gap-3", before ? "justify-between" : "justify-end")}>
        {before ? (
          <Button variant="secondary" aria-disabled={pending} onClick={() => (pending ? undefined : show(before))}>
            {screen === "costs" ? "Back to budget" : "Back"}
          </Button>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {editing && !last ? (
            <Button variant="ghost" aria-disabled={pending} onClick={() => submit(true)}>
              Save and see my courses
            </Button>
          ) : null}
          <Button type="submit" aria-disabled={pending}>
            {pending ? "Saving…" : last ? "Show my right-fit courses" : "Next"}
          </Button>
        </div>
      </div>
    </form>
  );
}
