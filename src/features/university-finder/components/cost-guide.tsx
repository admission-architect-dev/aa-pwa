"use client";

import { useEffect, useState } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { COUNTRY_NAMES } from "../constants/university.constants";
import type { CountryCostGuide } from "../cost-guide";
import { lakhs } from "../right-fit-text";
import { getCostGuide } from "../server/actions";
import type { QuizAnswers } from "../server/finder-quiz";

/** Typical yearly tuition per country. A country without enough fees shows no number. */
export function CostGuideList({ countries }: { countries: readonly CountryCostGuide[] }) {
  const known = countries.filter((country) => country.status === "ok");
  const collecting = countries.filter((country) => country.status !== "ok");
  return (
    <ul className="divide-y divide-line rounded-[18px] border border-line">
      {[...known, ...collecting].map((guide) => (
        <li key={guide.country} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <span className="font-bold text-brand">{COUNTRY_NAMES[guide.country] ?? guide.country}</span>
          {guide.status === "ok" ? (
            <span>
              Typically about <strong>{lakhs(guide.typicalPkr)}</strong> a year
              <span className="block text-sm text-ink-muted sm:text-right">Lower-cost courses: about {lakhs(guide.lowPkr)}</span>
            </span>
          ) : (
            <span className="text-sm text-ink-muted">We&apos;re still collecting fees for this country</span>
          )}
        </li>
      ))}
    </ul>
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
