"use client";

import Link from "next/link";
import { useId, useState, useSyncExternalStore } from "react";

import { buttonClassName } from "@/components/ui/button";

import type { CostKeyLabel, CostOptionsView } from "../types/cost.types";
import { calculateCost } from "../utils/calculate-cost";
import { formatMoney } from "../utils/money";

const subscribeNever = () => () => undefined;

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "Asia/Karachi" });

function ChoiceGroup({ legend, options, value, onChange }: { legend: string; options: CostKeyLabel[]; value: string | undefined; onChange: (key: string) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-ink">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.key} className="cursor-pointer">
            <input type="radio" name={name} value={option.key} checked={value === option.key} onChange={() => onChange(option.key)} className="peer sr-only" />
            <span className="inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:text-brand-strong peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-1">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** COST-02: updates instantly with the same calculation the server uses. Choices stay in this browser. */
export function CostCalculator({ options }: { options: CostOptionsView }) {
  const [cityTier, setCityTier] = useState<string | undefined>();
  const [selections, setSelections] = useState<Record<string, string>>({});
  // Choices stay disabled until the page is interactive: a tap before then would look
  // selected without being counted, and tapping it again wouldn't register.
  const interactive = useSyncExternalStore(subscribeNever, () => true, () => false);

  const totalQuestions = options.questions.length + 1;
  const answered = Object.keys(selections).length + (cityTier ? 1 : 0);
  const result = cityTier ? calculateCost(options, { cityTier, selections }) : null;
  const estimate = result?.ok ? result : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <form className="rounded-card border border-line bg-surface p-6 sm:p-8" onSubmit={(event) => event.preventDefault()}>
        <fieldset disabled={!interactive} className="flex flex-col gap-6">
          <legend className="sr-only">Your living costs</legend>
        <ChoiceGroup legend="Where will you live?" options={options.cityTiers} value={cityTier} onChange={setCityTier} />
        {options.categories.map((category) => (
          <section key={category.key} aria-labelledby={`cost-${category.key}`} className="flex flex-col gap-5 border-t border-line pt-5">
            <h2 id={`cost-${category.key}`} className="text-lg font-semibold">
              {category.label}
            </h2>
            {options.questions
              .filter((question) => question.category === category.key)
              .map((question) => (
                <ChoiceGroup
                  key={question.key}
                  legend={question.label}
                  options={question.options}
                  value={selections[question.key]}
                  onChange={(key) => setSelections((current) => ({ ...current, [question.key]: key }))}
                />
              ))}
          </section>
        ))}
        </fieldset>
      </form>

      <section aria-labelledby="cost-result-heading" className="rounded-card border border-line bg-surface p-6 sm:p-8 lg:sticky lg:top-6">
        <h2 id="cost-result-heading" className="text-lg font-semibold">
          Your monthly estimate
        </h2>
        <div aria-live="polite">
          {estimate ? (
            <>
              <p className="mt-2 text-4xl font-extrabold tracking-tight tabular-nums">{formatMoney(estimate.totalMinor, estimate.currency)}</p>
              <p className="text-sm text-ink-muted">per month, not including tuition</p>
            </>
          ) : (
            <p className="mt-2 text-ink-muted">
              {answered} of {totalQuestions} answered. Choose an answer for each question to see your estimate.
            </p>
          )}
        </div>
        {estimate ? (
          <>
            <dl className="mt-6 flex flex-col divide-y divide-line">
              {estimate.categories.map((category) => (
                <div key={category.key} className="flex justify-between gap-4 py-2">
                  <dt>{category.label}</dt>
                  <dd className="font-semibold tabular-nums">{formatMoney(category.subtotalMinor, estimate.currency)}</dd>
                </div>
              ))}
            </dl>
            <Link href="/contact?utm_source=cost-calculator" className={`${buttonClassName({ size: "lg" })} mt-6 w-full`}>
              Talk to a counsellor
            </Link>
          </>
        ) : null}
        <p className="mt-6 text-xs text-ink-muted">
          This is an estimate and excludes tuition. Your real costs will vary. Rates last updated {dateFormat.format(new Date(options.effectiveFrom))}.
        </p>
      </section>
    </div>
  );
}
