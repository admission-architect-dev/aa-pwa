"use client";

import Link from "next/link";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";
import { toMinor } from "@/features/payments/money";
import { GRADING_SYSTEMS } from "@/features/profiles/constants/profile.constants";

import { COUNTRY_NAMES, DATA_CREDITS, ENTRY_ROUTE_LABELS, ENTRY_ROUTES, type EntryRoute, LEVEL_LABELS, LEVELS, MONTHS } from "../constants/university.constants";
import { NO_GRADE_REASON, SUBJECT_KEYS, SUBJECTS } from "../matching";
import { addFavourite, explainUniversityResults, removeFavourite, searchUniversities } from "../server/actions";
import type { SearchResult } from "../server/universities";
import { CourseCard } from "./course-card";

type Criteria = Parameters<typeof searchUniversities>[0];
type Paging = { total: number; page: number; pageSize: number };

const count = (value: number) => value.toLocaleString("en-GB", { maximumFractionDigits: 0 });

/** Data credits (HESA, CRICOS) under the results (never on course cards or shortlists). */
export function FinderDataCredit() {
  return (
    <>
      {DATA_CREDITS.map(({ credit, licenceUrl }) => (
        <p key={licenceUrl} className="text-xs text-ink-muted">
          {credit}{" "}
          <a href={licenceUrl} className="underline" rel="noopener noreferrer" target="_blank">
            Licence
          </a>
        </p>
      ))}
    </>
  );
}

/** "Showing 51–100 of 25,842 courses", or the plain count when it fits on one page. */
export function resultsHeading({ total, page, pageSize }: Paging, shown: number): string {
  if (total === 0) return "No courses matched";
  const noun = `course${total === 1 ? "" : "s"}`;
  if (total <= pageSize && page === 1) return `${count(total)} ${noun} found`;
  const first = (page - 1) * pageSize + 1;
  return `Showing ${count(first)}–${count(first + Math.max(shown, 1) - 1)} of ${count(total)} ${noun}`;
}
type Level = (typeof LEVELS)[number];

const LEVEL_MESSAGE = "Choose a study level.";
const CHIP =
  "inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-surface px-4 text-sm font-bold text-brand hover:border-brand has-checked:border-brand has-checked:bg-brand has-checked:text-on-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand";

/** Whether grades could be compared for this result (otherwise its fit is "unknown", QA #39). */
/**
 * QA 17 Dec: when no course could be rated, say why. Ask for grades only when the search had none;
 * if it had them, the courses are missing their entry details.
 */
export function fitHint(results: readonly Pick<SearchResult, "fit">[], gradesGiven: boolean): "add-grades" | "no-entry-details" | null {
  if (results.length === 0 || results.some(gradeCompared)) return null;
  return gradesGiven ? "no-entry-details" : "add-grades";
}

export function gradeCompared(result: Pick<SearchResult, "fit">): boolean {
  return result.fit !== "unknown";
}

function readCriteria(form: FormData): { criteria: Criteria; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const level = text("level");
  if (!level) errors.level = LEVEL_MESSAGE;
  const gradeScore = text("gradeScore");
  const budgetMin = text("budgetMin");
  const budgetMax = text("budgetMax");
  let budget: Criteria["budget"] = null;
  if (budgetMin || budgetMax) {
    const minMinor = budgetMin ? toMinor(budgetMin) : 0;
    const maxMinor = toMinor(budgetMax);
    if (minMinor === null) errors["budget.minMinor"] = "Enter an amount";
    if (maxMinor === null) errors["budget.maxMinor"] = "Enter the most you can spend a year";
    if (minMinor !== null && maxMinor !== null) budget = { minMinor, maxMinor, currency: text("budgetCurrency") as "PKR" };
  }
  const subject = text("subject");
  return {
    errors,
    criteria: {
      useProfile: form.get("useProfile") === "on",
      countries: form.getAll("countries").map(String),
      level: level ? (level as (typeof LEVELS)[number]) : null,
      major: text("major"),
      subjects: subject ? [subject as (typeof SUBJECT_KEYS)[number]] : [],
      grade: gradeScore ? { system: text("gradeSystem") as "cgpa_4", score: Number(gradeScore) } : null,
      budget,
      ielts: text("ielts") ? Number(text("ielts")) : null,
      intakeMonth: text("intakeMonth") ? Number(text("intakeMonth")) : null,
      entryRoutes: form.getAll("entryRoutes").map((route) => String(route) as EntryRoute),
    },
  };
}

/** UNI-01 search form and results; UNI-04 favourites; UNI-05 optional summary. */
export function FinderSearch({ countries, savedIds, profileLevel = null, initialCountries = [] }: { countries: string[]; savedIds: string[]; profileLevel?: Level | null; /** QA #35: ticked from the link, e.g. ?country=GB. */ initialCountries?: string[] }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [criteria, setCriteria] = useState<Criteria | null>(null);
  const [paging, setPaging] = useState<Paging>({ total: 0, page: 1, pageSize: 50 });
  const [filled, setFilled] = useState<string[]>([]);
  /** Whether the search had the student's grades (typed or from the profile). */
  const [gradesGiven, setGradesGiven] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [saved, setSaved] = useState<Set<string>>(() => new Set(savedIds));
  const [pending, startTransition] = useTransition();
  const [explaining, startExplaining] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const read = readCriteria(new FormData(event.currentTarget));
    setErrors(read.errors);
    setAlert(null);
    setSummary(null);
    if (Object.keys(read.errors).length > 0) return;
    search(read.criteria, 1);
  }

  /** Every match is ranked on the server; this asks for one page of 50. */
  function search(next: Criteria, page: number) {
    startTransition(async () => {
      const result = await searchUniversities({ ...next, page });
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setAlert({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
        // R157: a refused search mustn't leave the last one's courses looking like its answer.
        if (page === 1) setResults(null);
        return;
      }
      setSummary(null);
      setCriteria(next);
      setResults(result.data.results);
      setPaging({ total: result.data.total, page: result.data.page, pageSize: result.data.pageSize });
      setFilled(result.data.criteria.fromProfile);
      setGradesGiven(result.data.criteria.percent !== null);
      if (page > 1) document.getElementById("results-heading")?.scrollIntoView({ block: "start" });
    });
  }

  function onExplain() {
    if (!criteria) return;
    startExplaining(async () => {
      const result = await explainUniversityResults({ ...criteria, page: paging.page });
      setSummary(result.ok ? result.data.summary : result.error.message);
    });
  }

  function toggle(courseId: string) {
    const isSaved = saved.has(courseId);
    startTransition(async () => {
      const result = isSaved ? await removeFavourite({ courseId }) : await addFavourite({ courseId });
      if (!result.ok) {
        setAlert({ tone: "error", text: result.error.message });
        return;
      }
      setSaved((current) => {
        const next = new Set(current);
        if (isSaved) next.delete(courseId);
        else next.add(courseId);
        return next;
      });
    });
  }

  return (
    <div className="flex flex-col gap-8">
      <form method="post" onSubmit={onSubmit} noValidate className="grid gap-4 rounded-[22px] border border-line bg-surface p-5 sm:grid-cols-2 sm:p-6">
        {alert ? (
          <div className="sm:col-span-2">
            <FormAlert tone={alert.tone}>{alert.text}</FormAlert>
          </div>
        ) : null}
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="useProfile" defaultChecked />
          Fill anything I leave empty from my profile
        </label>
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-sm font-semibold">Countries</legend>
          <div className="flex flex-wrap gap-2">
            {countries.map((code) => (
              <label key={code} className={CHIP}>
                <input type="checkbox" name="countries" value={code} defaultChecked={initialCountries.includes(code)} className="sr-only" />
                {COUNTRY_NAMES[code] ?? code}
              </label>
            ))}
          </div>
          {errors.countries ? <span className={ERROR_CLASS}>{errors.countries}</span> : null}
        </fieldset>
        <fieldset className="sm:col-span-2" aria-describedby="entry-route-hint">
          <legend className="mb-1 text-sm font-semibold">
            Entry route <span className="font-normal text-ink-muted">(optional)</span>
          </legend>
          <p id="entry-route-hint" className="mb-2 text-sm text-ink-muted">
            Not eligible for direct entry? Pick the foundation options to see courses you can start with a foundation year.
          </p>
          <div className="flex flex-wrap gap-2">
            {ENTRY_ROUTES.map((route) => (
              <label key={route} className={CHIP}>
                <input type="checkbox" name="entryRoutes" value={route} className="sr-only" />
                {ENTRY_ROUTE_LABELS[route]}
              </label>
            ))}
          </div>
        </fieldset>
        <label className={LABEL_CLASS}>
          Level
          <select name="level" defaultValue={profileLevel ?? ""} aria-describedby={profileLevel ? undefined : "level-hint"} className={inputClassName(Boolean(errors.level))}>
            <option value="" disabled={Boolean(profileLevel)}>
              Choose a level
            </option>
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                {LEVEL_LABELS[level]}
              </option>
            ))}
          </select>
          {errors.level ? <span className={ERROR_CLASS}>{errors.level}</span> : null}
          {profileLevel ? null : (
            <span id="level-hint" className="text-sm font-normal text-ink-muted">
              or{" "}
              <Link href="/profile" className="font-semibold text-link underline">
                add it to your profile
              </Link>
            </span>
          )}
        </label>
        <label className={LABEL_CLASS}>
          What do you want to study?
          <input name="major" maxLength={120} placeholder="e.g. Data science, MBA" className={inputClassName(Boolean(errors.major))} />
          {errors.major ? <span className={ERROR_CLASS}>{errors.major}</span> : null}
        </label>
        <label className={LABEL_CLASS}>
          Or pick a subject <span className="font-normal text-ink-muted">(optional)</span>
          <select name="subject" defaultValue="" className={inputClassName()}>
            <option value="">Any</option>
            {SUBJECT_KEYS.map((key) => (
              <option key={key} value={key}>
                {SUBJECTS[key].label}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className={LABEL_CLASS}>
            Grades
            <select name="gradeSystem" defaultValue="cgpa_4" className={inputClassName()}>
              {Object.entries(GRADING_SYSTEMS).map(([key, system]) => (
                <option key={key} value={key}>
                  {system.label}
                </option>
              ))}
            </select>
          </label>
          <label className={LABEL_CLASS}>
            Score
            <input name="gradeScore" inputMode="decimal" placeholder="3.2" className={inputClassName(Boolean(errors["grade.score"]))} />
            {errors["grade.score"] ? <span className={ERROR_CLASS}>{errors["grade.score"]}</span> : null}
          </label>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:col-span-2">
          <label className={LABEL_CLASS}>
            Budget from
            <input name="budgetMin" inputMode="decimal" placeholder="0" className={inputClassName(Boolean(errors["budget.minMinor"]))} />
            {errors["budget.minMinor"] ? <span className={ERROR_CLASS}>{errors["budget.minMinor"]}</span> : null}
          </label>
          <label className={LABEL_CLASS}>
            to (a year)
            <input name="budgetMax" inputMode="decimal" placeholder="6,000,000" className={inputClassName(Boolean(errors["budget.maxMinor"]))} />
            {errors["budget.maxMinor"] ? <span className={ERROR_CLASS}>{errors["budget.maxMinor"]}</span> : null}
          </label>
          <label className={LABEL_CLASS}>
            Currency
            <select name="budgetCurrency" defaultValue="PKR" className={inputClassName()}>
              <option>PKR</option>
              <option>USD</option>
              <option>GBP</option>
            </select>
          </label>
        </div>
        <label className={LABEL_CLASS}>
          IELTS overall <span className="font-normal text-ink-muted">(optional)</span>
          <input name="ielts" inputMode="decimal" placeholder="6.5" className={inputClassName(Boolean(errors.ielts))} />
          {errors.ielts ? <span className={ERROR_CLASS}>{errors.ielts}</span> : null}
        </label>
        <label className={LABEL_CLASS}>
          Start month <span className="font-normal text-ink-muted">(optional)</span>
          <select name="intakeMonth" defaultValue="" className={inputClassName()}>
            <option value="">Any</option>
            {MONTHS.map((month, index) => (
              <option key={month} value={index + 1}>
                {month}
              </option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Searching…" : "Find courses"}
          </Button>
        </div>
      </form>

      {results ? (
        <section aria-labelledby="results-heading" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="results-heading" className="text-lg font-extrabold text-brand">
              {resultsHeading(paging, results.length)}
            </h2>
            {results.length > 0 ? (
              <Button type="button" variant="secondary" onClick={onExplain} disabled={explaining}>
                {explaining ? "Writing summary…" : "Explain these results"}
              </Button>
            ) : null}
          </div>
          {filled.length > 0 ? <p className="text-sm text-ink-muted">Filled from your profile: {filled.join(", ")}.</p> : null}
          {summary ? (
            <div aria-live="polite" className="rounded-[18px] border border-line bg-brand-soft p-4 text-sm">
              <p className="mb-1 font-semibold">Summary (AI, based only on these results)</p>
              <p className="whitespace-pre-line">{summary}</p>
            </div>
          ) : null}
          {results.length === 0 ? <p className="text-ink-muted">Try a bigger budget, more countries or a broader subject.</p> : null}
          {fitHint(results, gradesGiven) === "no-entry-details" ? (
            <p className="rounded-[18px] border border-line bg-canvas p-4 text-sm">We don&apos;t have these courses&apos; entry details yet, so we can&apos;t rate your chances.</p>
          ) : fitHint(results, gradesGiven) === "add-grades" ? (
            <p className="rounded-[18px] border border-line bg-canvas p-4 text-sm">
              Add your grades to your profile to see Reach, Target or Safe.{" "}
              <Link href="/profile" className="font-semibold text-link underline">
                Go to my profile
              </Link>
            </p>
          ) : null}
          <ul className="flex flex-col gap-3">
            {results.map((result) => (
              <li key={result.courseId}>
                <CourseCard
                  course={result}
                  fit={result.fit}
                  reasons={result.reasons.filter((reason) => reason !== NO_GRADE_REASON)}
                >
                  <Button type="button" variant={saved.has(result.courseId) ? "secondary" : "primary"} onClick={() => toggle(result.courseId)} disabled={pending} aria-pressed={saved.has(result.courseId)}>
                    {saved.has(result.courseId) ? "Saved ✓" : "Save"}
                  </Button>
                </CourseCard>
              </li>
            ))}
          </ul>
          {paging.total > paging.pageSize && criteria ? (
            <nav aria-label="Result pages" className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="secondary" onClick={() => search(criteria, paging.page - 1)} disabled={pending || paging.page <= 1}>
                Previous 50
              </Button>
              <span className="text-sm text-ink-muted">
                Page {count(paging.page)} of {count(Math.ceil(paging.total / paging.pageSize))}
              </span>
              <Button type="button" variant="secondary" onClick={() => search(criteria, paging.page + 1)} disabled={pending || paging.page * paging.pageSize >= paging.total}>
                Next 50
              </Button>
            </nav>
          ) : null}
          <p className="text-xs text-ink-muted">Fees change. Always check the current fee with the university before you apply.</p>
          <FinderDataCredit />
        </section>
      ) : null}
    </div>
  );
}
