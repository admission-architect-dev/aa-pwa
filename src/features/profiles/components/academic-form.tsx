"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { fieldErrors, formValues } from "@/features/auth/components/field-errors";
import type { CountryOption } from "@/lib/countries";

import {
  BUDGET_CURRENCIES,
  CURRENT_LEVELS,
  EXAMS,
  type Exam,
  GRADING_SYSTEMS,
  INTAKE_TERMS,
  SCORE_SOURCE_LABELS,
  type ScoreSource,
  MAX_MAJORS,
  MAX_TARGET_COUNTRIES,
  TARGET_LEVELS,
} from "../constants/profile.constants";
import { addTestScore, deleteTestScore, updateAcademicProfile } from "../server/actions";
import { CountryChips, TextChips } from "@/components/forms/pickers";

type Academic = {
  currentLevel: string | null;
  institution: string | null;
  grade: { system: string; score: number } | null;
  targetLevel: string | null;
  targetCountries: string[];
  majors: string[];
  intake: { term: string; year: number } | null;
  budget: { currency: string; min: number; max: number } | null;
};

const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

/** PROF-02 academic profile. Empty fields are saved as "not given". */
export function AcademicForm({ initial, thisYear, countries }: { initial: Academic; thisYear: number; countries: readonly CountryOption[] }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const v = formValues(event.currentTarget);
    const academic = {
      currentLevel: v.currentLevel || null,
      institution: v.institution ?? "",
      grade: v.gradeSystem && v.gradeScore ? { system: v.gradeSystem, score: v.gradeScore } : null,
      targetLevel: v.targetLevel || null,
      targetCountries: list(v.targetCountries).map((code) => code.toUpperCase()),
      majors: list(v.majors),
      intake: v.intakeTerm && v.intakeYear ? { term: v.intakeTerm, year: v.intakeYear } : null,
      budget: v.budgetMin || v.budgetMax ? { currency: v.budgetCurrency || "PKR", min: v.budgetMin || "0", max: v.budgetMax || "0" } : null,
    };
    setMessage(null);
    startTransition(async () => {
      const result = await updateAcademicProfile({ academic });
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setMessage({ tone: "error", text: result.error.message });
        return;
      }
      setErrors({});
      setMessage({ tone: "success", text: "Saved." });
      router.refresh();
    });
  }

  const error = (key: string) => (errors[key] ? <span className={ERROR_CLASS}>{errors[key]}</span> : null);
  const years = Array.from({ length: 4 }, (_, index) => thisYear + index);

  return (
    <form method="post" onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      <label className={LABEL_CLASS}>
        Current level
        <select name="currentLevel" defaultValue={initial.currentLevel ?? ""} className={inputClassName()}>
          <option value="">Not set</option>
          {Object.entries(CURRENT_LEVELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        School, college or university
        <input name="institution" defaultValue={initial.institution ?? ""} maxLength={150} className={inputClassName(Boolean(errors.institution))} />
        {error("institution")}
      </label>
      <label className={LABEL_CLASS}>
        Grading system
        <select name="gradeSystem" defaultValue={initial.grade?.system ?? ""} className={inputClassName()}>
          <option value="">Not set</option>
          {Object.entries(GRADING_SYSTEMS).map(([value, system]) => (
            <option key={value} value={value}>{system.label}</option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Your grade
        <input name="gradeScore" inputMode="decimal" defaultValue={initial.grade?.score ?? ""} className={inputClassName(Boolean(errors["grade.score"]))} />
        {error("grade.score")}
      </label>
      <label className={LABEL_CLASS}>
        Level you want to study
        <select name="targetLevel" defaultValue={initial.targetLevel ?? ""} className={inputClassName()}>
          <option value="">Not set</option>
          {Object.entries(TARGET_LEVELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2">
        <CountryChips
          name="targetCountries"
          label="Countries you're considering"
          hint={`Pick up to ${MAX_TARGET_COUNTRIES}.`}
          max={MAX_TARGET_COUNTRIES}
          noun="country"
          defaultCodes={initial.targetCountries}
          options={countries}
          error={errors.targetCountries ?? errors["targetCountries.0"]}
        />
      </div>
      <div className="sm:col-span-2">
        <TextChips
          name="majors"
          label="Subjects you want to study"
          hint={`Add one at a time, up to ${MAX_MAJORS}.`}
          max={MAX_MAJORS}
          noun="subject"
          defaultValues={initial.majors}
          placeholder="e.g. Computer Science"
          error={errors.majors ?? errors["majors.0"]}
        />
      </div>
      <label className={LABEL_CLASS}>
        Intake
        <select name="intakeTerm" defaultValue={initial.intake?.term ?? ""} className={inputClassName()}>
          <option value="">Not set</option>
          {Object.entries(INTAKE_TERMS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Intake year
        <select name="intakeYear" defaultValue={initial.intake?.year ?? ""} className={inputClassName(Boolean(errors["intake.year"]))}>
          <option value="">Not set</option>
          {years.map((year) => (
            <option key={year} value={year}>{year}</option>
          ))}
        </select>
        {error("intake.year")}
      </label>
      <fieldset className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-semibold">Yearly budget for fees and living</legend>
        <label className={LABEL_CLASS}>
          Currency
          <select name="budgetCurrency" defaultValue={initial.budget?.currency ?? "PKR"} className={inputClassName()}>
            {BUDGET_CURRENCIES.map((currency) => (
              <option key={currency} value={currency}>{currency}</option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          From
          <input name="budgetMin" inputMode="numeric" defaultValue={initial.budget?.min ?? ""} className={inputClassName(Boolean(errors["budget.min"]))} />
          {error("budget.min")}
        </label>
        <label className={LABEL_CLASS}>
          To
          <input name="budgetMax" inputMode="numeric" defaultValue={initial.budget?.max ?? ""} className={inputClassName(Boolean(errors["budget.max"]))} />
        </label>
      </fieldset>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save academic profile"}
        </Button>
      </div>
    </form>
  );
}

type Score = { id: string; exam: Exam; component: string; score: number; takenOn: string | null; source: ScoreSource };

/** PROF-02/03: the student's scores. Mock and verified scores are labelled and can't be removed here. */
export function TestScores({ scores }: { scores: Score[] }) {
  const router = useRouter();
  const [exam, setExam] = useState<Exam>("IELTS");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const components = Object.keys(EXAMS[exam].components);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const v = formValues(form);
    setError(null);
    startTransition(async () => {
      const result = await addTestScore({ exam, component: v.component ?? "overall", score: v.score ?? "", takenOn: v.takenOn || null });
      if (!result.ok) {
        setError(result.error.details[0]?.message ?? result.error.message);
        return;
      }
      form.reset();
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {scores.length > 0 ? (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {scores.map((score) => (
            <li key={score.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="font-semibold">
                  {EXAMS[score.exam].label} {score.component.replace(/_/g, " ")}: {score.score}
                </span>
                <span className="block text-sm text-ink-muted">
                  {SCORE_SOURCE_LABELS[score.source]}
                  {score.takenOn ? `, taken ${score.takenOn}` : ""}
                </span>
              </span>
              {score.source === "self_reported" ? (
                <Button
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      await deleteTestScore({ scoreId: score.id });
                      router.refresh();
                    })
                  }
                >
                  Remove
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-ink-muted">No scores yet.</p>
      )}
      <form method="post" onSubmit={onSubmit} className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-4" noValidate>
        <h3 className="font-semibold sm:col-span-4">Add a score</h3>
        {error ? <div className="sm:col-span-4"><FormAlert tone="error">{error}</FormAlert></div> : null}
        <label className={LABEL_CLASS}>
          Exam
          <select value={exam} onChange={(event) => setExam(event.target.value as Exam)} className={inputClassName()}>
            {Object.entries(EXAMS).map(([value, definition]) => (
              <option key={value} value={value}>{definition.label}</option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Part
          <select name="component" className={inputClassName()}>
            {components.map((component) => (
              <option key={component} value={component} className="capitalize">{component.replace(/_/g, " ")}</option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Score
          <input name="score" inputMode="decimal" required className={inputClassName()} />
        </label>
        <DateField name="takenOn" label="Date taken" years={{ from: new Date().getFullYear() - 10, to: new Date().getFullYear() }} className="sm:col-span-4" />
        <div className="sm:col-span-4">
          <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add score"}</Button>
          <p className="mt-2 text-sm text-ink-muted">Scores you add are marked self-reported until our team checks your official report.</p>
        </div>
      </form>
    </div>
  );
}
