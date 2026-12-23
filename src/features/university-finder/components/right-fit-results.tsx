"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { type KeyboardEvent, useEffect, useRef, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button, buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import { type QuizSort, quizToSearch } from "../quiz-to-search";
import { EMPTY_DRAFT, type FilterDraft, filtersFromDraft, hasFilters, openingGroup, placementYearIsOn } from "../right-fit-text";
import { addFavourite, getRightFitResults, removeFavourite } from "../server/actions";
import type { QuizAnswers } from "../server/finder-quiz";
import type { RightFitFilters, RightFitGroup, RightFitPage } from "../server/right-fit";
import { CourseCard } from "./course-card";
import { FinderDataCredit, resultsHeading } from "./finder-search";
import { AnswerChips, EditAnswers, FilterForm, NoCourses, ResultNotes, WhyThisFits } from "./right-fit-parts";

type Query = { group: RightFitGroup; page: number; sort: QuizSort | null; filters: RightFitFilters; /** First load: open the tab that has courses. */ opening: boolean };
type Done = Extract<RightFitPage, { quizDone: true }>;
type Loaded = { query: Query; data: Done | null; error: string | null };

const TABS: { group: RightFitGroup; label: string }[] = [
  { group: "rated", label: "Rated for you" },
  { group: "unrated", label: "Can't rate yet" },
];
const SORTS: Record<QuizSort, string> = { best_fit: "Best fit", lowest_fee: "Lowest fee", shortest: "Shortest" };
const LOAD_FAILED = "We couldn't load your courses just now. Check your connection and try again.";
const count = (value: number) => value.toLocaleString("en-GB", { maximumFractionDigits: 0 });

type RightFitResultsProps = { answers: QuizAnswers; savedIds: readonly string[]; onEdit: () => void; onNotDone: () => void };

/** "Your right-fit courses": two tabs, filters and sorting. The server builds the search from the saved answers. */
export function RightFitResults({ answers, savedIds, onEdit, onNotDone }: RightFitResultsProps) {
  const [query, setQuery] = useState<Query>({ group: "rated", page: 1, sort: null, filters: {}, opening: true });
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<FilterDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<{ feeMin?: string; feeMax?: string }>({});
  const [saved, setSaved] = useState<Set<string>>(() => new Set(savedIds));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const tabs = useRef<Partial<Record<RightFitGroup, HTMLButtonElement | null>>>({});

  useEffect(() => {
    let current = true;
    const { group, page, sort, filters, opening } = query;
    getRightFitResults({ group, page, filters, ...(sort ? { sort } : {}) })
      .then((result) => {
        if (!current) return;
        if (!result.ok) setLoaded({ query, data: null, error: result.error.message });
        else if (!result.data.quizDone) onNotDone();
        else if (opening && group !== openingGroup(result.data.counts)) setQuery({ ...query, group: openingGroup(result.data.counts), opening: false });
        else setLoaded({ query, data: result.data, error: null });
      })
      .catch(() => {
        if (current) setLoaded({ query, data: null, error: LOAD_FAILED });
      });
    return () => {
      current = false;
    };
  }, [query, onNotDone]);

  const loading = loaded?.query !== query;
  const data = loaded?.data ?? null;
  const counts = data?.counts ?? null;
  const filtered = hasFilters(query.filters);
  const fresh = !loading && data ? data : null;
  const total = fresh ? fresh.counts[fresh.group] : 0;
  const title = loading ? "Finding your courses…" : fresh ? resultsHeading({ total, page: fresh.page, pageSize: fresh.pageSize }, fresh.results.length) : "Your courses";

  /** Every change starts at page 1 unless it's a page change. */
  const ask = (change: Partial<Query>) => setQuery((current) => ({ ...current, page: 1, opening: false, ...change }));

  function openTab(group: RightFitGroup) {
    if (group !== query.group) ask({ group });
  }

  function onTabKey(event: KeyboardEvent, index: number) {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const next = move ? (index + move + TABS.length) % TABS.length : event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    const { group } = TABS[next]!;
    openTab(group);
    tabs.current[group]?.focus();
  }

  function applyDraft(next: FilterDraft, focusHeading = false) {
    const read = filtersFromDraft(next);
    setDraft(next);
    setErrors(read.errors);
    if (Object.keys(read.errors).length > 0) return;
    ask({ filters: read.filters });
    if (focusHeading) heading.current?.focus();
  }

  function toggle(courseId: string) {
    const isSaved = saved.has(courseId);
    setSaveError(null);
    startSaving(async () => {
      try {
        const result = isSaved ? await removeFavourite({ courseId }) : await addFavourite({ courseId });
        if (!result.ok) {
          setSaveError(result.error.message);
          return;
        }
        setSaved((current) => {
          const next = new Set(current);
          if (isSaved) next.delete(courseId);
          else next.add(courseId);
          return next;
        });
      } catch {
        setSaveError("We couldn't update your saved courses. Check your connection and try again.");
      }
    });
  }

  function changePage(page: number) {
    ask({ page });
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <AnswerChips answers={answers} />
        <div>
          <EditAnswers onEdit={onEdit} />
        </div>
      </div>
      <ResultNotes answers={answers} counts={fresh ? counts : null} filtered={filtered} onEdit={onEdit} />

      <div className="flex flex-col gap-4">
        <div role="tablist" aria-label="Your courses" className="grid grid-cols-2 gap-1 rounded-[18px] border border-line bg-canvas p-1 sm:max-w-lg">
          {TABS.map(({ group, label }, index) => {
            const selected = query.group === group;
            return (
              <button
                key={group}
                ref={(node) => {
                  tabs.current[group] = node;
                }}
                type="button"
                role="tab"
                id={`tab-${group}`}
                aria-selected={selected}
                aria-controls="right-fit-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => openTab(group)}
                onKeyDown={(event) => onTabKey(event, index)}
                className={`min-h-11 cursor-pointer rounded-[14px] px-2 py-1 text-sm font-bold sm:text-base ${selected ? "bg-brand text-on-brand" : "text-brand hover:bg-brand-soft"}`}
              >
                {label}
                {counts ? ` (${count(counts[group])})` : ""}
              </button>
            );
          })}
        </div>

        <details className="group rounded-[18px] border border-line bg-surface">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 font-bold text-brand [&::-webkit-details-marker]:hidden">
            Filters{filtered ? " (on)" : ""}
            <ChevronDown aria-hidden="true" className="size-5 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <FilterForm
            draft={draft}
            errors={errors}
            placementLocked={placementYearIsOn(answers)}
            showFit={query.group === "rated"}
            canClear={filtered}
            onChange={(change) => setDraft((current) => ({ ...current, ...change }))}
            onApply={() => applyDraft(draft)}
            onClear={() => applyDraft(EMPTY_DRAFT, true)}
          />
        </details>
      </div>

      <section role="tabpanel" id="right-fit-panel" aria-labelledby={`tab-${query.group}`} aria-busy={loading} className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-lg font-extrabold text-brand outline-none">
            {title}
          </h2>
          <span role="status" className="sr-only">
            {title}
          </span>
          <label className={LABEL_CLASS}>
            Sort by
            <select value={query.sort ?? quizToSearch(answers).sort} onChange={(event) => ask({ sort: event.target.value as QuizSort })} className={inputClassName()}>
              {Object.entries(SORTS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {fresh?.group === "unrated" && fresh.counts.rated > 0 && total > 0 ? <p className="text-sm text-ink-muted">These courses match your answers, but we can&apos;t rate them as Safe, Target or Reach yet. That doesn&apos;t mean they&apos;re a bad fit.</p> : null}
        {saveError ? <FormAlert tone="error">{saveError}</FormAlert> : null}

        {!loading && loaded?.error ? (
          <div className="flex flex-col items-start gap-3">
            <FormAlert tone="error">{loaded.error}</FormAlert>
            <Button variant="secondary" onClick={() => setQuery({ ...query })}>
              Try again
            </Button>
          </div>
        ) : null}

        {fresh && total === 0 ? (
          <NoCourses
            group={fresh.group}
            counts={fresh.counts}
            filters={query.filters}
            onClearCity={() => applyDraft({ ...draft, city: "" }, true)}
            onClearFilters={() => applyDraft(EMPTY_DRAFT, true)}
            onOtherGroup={() => {
              openTab(fresh.group === "rated" ? "unrated" : "rated");
              heading.current?.focus();
            }}
            onEdit={onEdit}
          />
        ) : null}

        {fresh && fresh.results.length > 0 ? (
          <>
            <ul className="flex flex-col gap-3">
              {fresh.results.map((result) => (
                <li key={result.courseId}>
                  <CourseCard course={result} fit={result.fit === "unknown" ? undefined : result.fit} why={<WhyThisFits reasons={result.reasons} />}>
                    <Button variant={saved.has(result.courseId) ? "secondary" : "primary"} onClick={() => toggle(result.courseId)} disabled={saving} aria-pressed={saved.has(result.courseId)}>
                      {saved.has(result.courseId) ? "Saved ✓" : "Save"}
                      <span className="sr-only"> {result.courseName}</span>
                    </Button>
                  </CourseCard>
                </li>
              ))}
            </ul>
            {total > fresh.pageSize ? (
              <nav aria-label="Result pages" className="flex flex-wrap items-center gap-3">
                <Button variant="secondary" onClick={() => changePage(fresh.page - 1)} disabled={fresh.page <= 1}>
                  Previous {fresh.pageSize}
                </Button>
                <span className="text-sm text-ink-muted">
                  Page {count(fresh.page)} of {count(Math.ceil(total / fresh.pageSize))}
                </span>
                <Button variant="secondary" onClick={() => changePage(fresh.page + 1)} disabled={fresh.page * fresh.pageSize >= total}>
                  Next {fresh.pageSize}
                </Button>
              </nav>
            ) : null}
          </>
        ) : null}
      </section>

      <Card tone="gold" className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-bold text-brand">Want help choosing? Book a session with our team.</p>
        <Link href="/mentorship" className={buttonClassName()}>
          Book a session
        </Link>
      </Card>
      <div className="flex flex-col gap-1">
        <p className="text-xs text-ink-muted">Fees change. Always check the current fee with the university before you apply.</p>
        <FinderDataCredit />
      </div>
    </div>
  );
}
