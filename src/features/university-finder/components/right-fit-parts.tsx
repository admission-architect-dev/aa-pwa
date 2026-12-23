import type { FormEvent, ReactNode } from "react";

import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { QUIZ_BUDGET_BANDS, QUIZ_INTERESTS, QUIZ_PRIORITIES, QUIZ_QUALIFICATIONS, QUIZ_STARTS } from "@/features/profiles/constants/finder-quiz.constants";

import { COUNTRY_NAMES, FIT_LABELS } from "../constants/university.constants";
import type { FitReason } from "../fit-reasons";
import { emptyResults, type FilterDraft, noRatingsText, placementYearIsOn, REASON_ICONS, reasonsHeading, reasonText } from "../right-fit-text";
import type { QuizAnswers } from "../server/finder-quiz";
import type { RightFitCounts, RightFitFilters, RightFitGroup } from "../server/right-fit";

const TEXT_BUTTON = "inline-flex min-h-11 cursor-pointer items-center font-semibold text-link underline";

/** Looks like a link: it opens the quiz on this same page, with the answers filled in. */
export function EditAnswers({ onEdit, children = "Edit my answers" }: { onEdit: () => void; children?: ReactNode }) {
  return (
    <button type="button" onClick={onEdit} className={TEXT_BUTTON}>
      {children}
    </button>
  );
}

const ICON_TONES: Record<FitReason["result"], string> = { met: "text-success", close: "text-warning", missing: "text-warning", not_met: "text-danger", unknown: "text-ink-muted", feature: "text-brand" };

/** "Why this fits you" or "How you match", from the server's reasons. Each line says its result in words; the icon only adds to it. */
export function WhyThisFits({ reasons }: { reasons: readonly FitReason[] }) {
  if (reasons.length === 0) return null;
  return (
    <div className="rounded-[14px] bg-canvas p-3">
      <h4 className="text-sm font-bold text-brand">{reasonsHeading(reasons)}</h4>
      <ul className="mt-1 flex flex-col gap-1 text-sm text-ink">
        {reasons.map((reason) => (
          <li key={reason.type} className="flex gap-2">
            <span aria-hidden="true" className={`w-4 shrink-0 text-center font-bold ${ICON_TONES[reason.result]}`}>
              {REASON_ICONS[reason.result]}
            </span>
            <span>{reasonText(reason)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The student's main answers, so they can see what the results are based on. */
export function AnswerChips({ answers }: { answers: QuizAnswers }) {
  const chips = [
    answers.qualification ? QUIZ_QUALIFICATIONS[answers.qualification] : null,
    answers.result,
    ...answers.interests.map((key) => QUIZ_INTERESTS[key]),
    answers.budgetBand ? `Budget: ${QUIZ_BUDGET_BANDS[answers.budgetBand]}` : null,
    ...(answers.anyCountry ? ["Any country"] : answers.countries.map((code) => COUNTRY_NAMES[code] ?? code)),
    ...answers.priorities.map((key) => QUIZ_PRIORITIES[key]),
    answers.preferredStart ? `Start: ${QUIZ_STARTS[answers.preferredStart]}` : null,
  ].filter((chip): chip is string => Boolean(chip));
  return (
    <ul aria-label="Your answers" className="flex flex-wrap gap-2">
      {chips.map((chip, index) => (
        <li key={`${index}-${chip}`} className="rounded-full bg-brand-soft px-3 py-1 text-sm font-semibold break-words text-brand">
          {chip}
        </li>
      ))}
    </ul>
  );
}

/** Notes above the results: why nothing is rated, and that the placement year answer hides other courses. */
export function ResultNotes({ answers, counts, filtered, onEdit }: { answers: QuizAnswers; counts: RightFitCounts | null; filtered: boolean; onEdit: () => void }) {
  const why = counts ? noRatingsText(counts, answers.result, filtered) : null;
  return (
    <>
      {placementYearIsOn(answers) ? (
        <Card tone="mist" className="flex flex-wrap items-center gap-x-3 px-4 py-2 text-sm">
          <p>
            <strong>{QUIZ_PRIORITIES.placement_year} is on.</strong> We&apos;re only showing courses with a placement year.
          </p>
          <EditAnswers onEdit={onEdit} />
        </Card>
      ) : null}
      {why ? (
        <Card tone="mist" className="flex flex-wrap items-center gap-x-3 px-4 py-2 text-sm">
          <p>{why}</p>
          <EditAnswers onEdit={onEdit} />
        </Card>
      ) : null}
    </>
  );
}

type NoCoursesProps = {
  group: RightFitGroup;
  counts: RightFitCounts;
  filters: RightFitFilters;
  onClearCity: () => void;
  onClearFilters: () => void;
  onOtherGroup: () => void;
  onEdit: () => void;
};

/** An empty tab: says why, and always offers a way out. */
export function NoCourses({ group, counts, filters, onClearCity, onClearFilters, onOtherGroup, onEdit }: NoCoursesProps) {
  const empty = emptyResults(group, counts, filters);
  const others = group === "rated" ? counts.unrated : counts.rated;
  return (
    <Card tone="mist" className="flex flex-col items-start gap-4 p-5">
      <p className="text-base">{empty.text}</p>
      <div className="flex flex-wrap items-center gap-3">
        {empty.clearCity ? <Button onClick={onClearCity}>Clear the city</Button> : null}
        {empty.clearFilters ? (
          <Button variant={empty.clearCity ? "secondary" : "primary"} onClick={onClearFilters}>
            Clear filters
          </Button>
        ) : null}
        {empty.otherGroup ? (
          <Button variant="secondary" onClick={onOtherGroup}>
            {group === "rated" ? "See “Can't rate yet”" : "See “Rated for you”"} ({others.toLocaleString("en-GB", { maximumFractionDigits: 0 })})
          </Button>
        ) : null}
        {empty.editAnswers ? <EditAnswers onEdit={onEdit} /> : null}
      </div>
    </Card>
  );
}

type FilterFormProps = {
  draft: FilterDraft;
  errors: { feeMin?: string; feeMax?: string };
  /** The placement year answer already filters on the server and can't be switched off here. */
  placementLocked: boolean;
  /** Safe / Target / Reach narrows the rated tab only. */
  showFit: boolean;
  canClear: boolean;
  onChange: (change: Partial<FilterDraft>) => void;
  onApply: () => void;
  onClear: () => void;
};

export function FilterForm({ draft, errors, placementLocked, showFit, canClear, onChange, onApply, onClear }: FilterFormProps) {
  return (
    <form
      method="post"
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onApply();
      }}
      className="grid items-start gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <TextField name="city" label="City" hint="Type the full city name, for example Manchester" maxLength={80} autoComplete="off" value={draft.city} onChange={(event) => onChange({ city: event.target.value })} />
      <TextField name="feeMin" label="Lowest yearly fee (PKR)" hint="Tuition only. Hides courses with no fee yet." inputMode="numeric" placeholder="0" autoComplete="off" value={draft.feeMin} error={errors.feeMin} onChange={(event) => onChange({ feeMin: event.target.value })} />
      <TextField name="feeMax" label="Highest yearly fee (PKR)" hint="Tuition only. Hides courses with no fee yet." inputMode="numeric" placeholder="6,000,000" autoComplete="off" value={draft.feeMax} error={errors.feeMax} onChange={(event) => onChange({ feeMax: event.target.value })} />
      <label className={LABEL_CLASS}>
        Course length
        <select value={draft.maxYears} onChange={(event) => onChange({ maxYears: event.target.value })} className={inputClassName()}>
          <option value="">Any length</option>
          {[1, 2, 3, 4, 5].map((years) => (
            <option key={years} value={years}>
              Up to {years} year{years === 1 ? "" : "s"}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Foundation year
        <select value={draft.foundationYear} onChange={(event) => onChange({ foundationYear: event.target.value as FilterDraft["foundationYear"] })} className={inputClassName()}>
          <option value="">With or without</option>
          <option value="yes">Only with a foundation year</option>
          <option value="no">Without a foundation year</option>
        </select>
      </label>
      {showFit ? (
        <label className={LABEL_CLASS}>
          Rating
          <select value={draft.fit} onChange={(event) => onChange({ fit: event.target.value as FilterDraft["fit"] })} className={inputClassName()}>
            <option value="">All ratings</option>
            {(["safe", "target", "reach"] as const).map((fit) => (
              <option key={fit} value={fit}>
                {FIT_LABELS[fit]}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {placementLocked ? null : (
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold sm:col-span-2 lg:col-span-3">
          <input type="checkbox" checked={draft.placementYear} onChange={(event) => onChange({ placementYear: event.target.checked })} className="size-5 accent-brand" />
          Only courses with a placement year
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
        <Button type="submit">Apply filters</Button>
        {canClear ? (
          <Button variant="ghost" onClick={onClear}>
            Clear filters
          </Button>
        ) : null}
        {errors.feeMin || errors.feeMax ? <span className={ERROR_CLASS}>Check the fee amounts.</span> : null}
      </div>
    </form>
  );
}
