"use client";

import { useEffect, useState } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { COUNTRY_NAMES } from "../constants/university.constants";
import { type CountryCostGuide, freeCoursesText } from "../cost-guide";
import { semesterNote } from "../fee-text";
import { lakhs } from "../right-fit-text";
import { getCostGuide } from "../server/actions";
import type { QuizAnswers } from "../server/finder-quiz";

/** One country's fees. Free courses are always said in words, apart from what the others charge. */
function CountryFees({ guide }: { guide: Exclude<CountryCostGuide, { status: "not_enough_data" }> }) {
  const free = freeCoursesText(guide);
  const contribution = semesterNote(guide.country, free !== null);
  const freeLine = free ? (
    <span className={free.lead ? "block" : "block text-sm text-ink-muted"}>
      {free.lead ? <strong>{free.text}</strong> : free.text} <span className="text-sm text-ink-muted">({free.count})</span>
    </span>
  ) : null;
  return (
    <span className="sm:text-right">
      {free?.lead ? freeLine : null}
      {guide.status === "ok" ? (
        <>
          <span className="block">
            {free?.lead ? "Courses that charge: typically" : "Typically"} about <strong>{lakhs(guide.typicalPkr)}</strong> a year
          </span>
          <span className="block text-sm text-ink-muted">Lower-cost courses: about {lakhs(guide.lowPkr)}</span>
        </>
      ) : null}
      {free && !free.lead ? freeLine : null}
      {contribution ? <span className="block text-sm text-ink-muted">{contribution}</span> : null}
    </span>
  );
}

/** Typical yearly tuition: a row per country with enough fees, then one line naming the others. Never a guessed number. */
export function CostGuideList({ countries }: { countries: readonly CountryCostGuide[] }) {
  const known = countries.filter((country) => country.status !== "not_enough_data");
  const collecting = countries.filter((country) => country.status === "not_enough_data").map((country) => COUNTRY_NAMES[country.country] ?? country.country);
  if (known.length === 0) return <p>We&apos;re still collecting tuition fees, so we can&apos;t show typical costs just yet. You can carry on without them.</p>;
  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-line rounded-[18px] border border-line">
        {known.map((guide) => (
          <li key={guide.country} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
            <span className="font-bold text-brand">{COUNTRY_NAMES[guide.country] ?? guide.country}</span>
            <CountryFees guide={guide} />
          </li>
        ))}
      </ul>
      {collecting.length > 0 ? <p className="text-sm text-ink-muted">We&apos;re still collecting fees for: {collecting.join(", ")}.</p> : null}
    </div>
  );
}

type Loaded = { attempt: number; countries: CountryCostGuide[] | null };

/** Shown after "Don't know" on the budget question. If it can't load, the student can still go on. */
export function CostGuide({ qualification }: { qualification: QuizAnswers["qualification"] }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    let current = true;
    getCostGuide(qualification ? { qualification } : {})
      .then((result) => (result.ok ? result.data.countries : null))
      .catch(() => null)
      .then((countries) => {
        if (current) setLoaded({ attempt, countries });
      });
    return () => {
      current = false;
    };
  }, [qualification, attempt]);

  const ready = loaded?.attempt === attempt ? loaded : null;
  return (
    <div className="flex flex-col gap-4">
      <p>
        These are tuition fees only. <strong>Living costs are not included.</strong> If this helps you pick a budget, go back and choose one. If not, carry on: we won&apos;t hide any courses because of cost.
      </p>
      {!ready ? (
        <p role="status" className="text-ink-muted">
          Loading typical fees…
        </p>
      ) : ready.countries ? (
        <CostGuideList countries={ready.countries} />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <FormAlert tone="error">We couldn&apos;t load typical fees just now. You can try again, or carry on without them.</FormAlert>
          <Button variant="secondary" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}
