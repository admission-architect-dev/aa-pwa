"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { PageHeader } from "@/components/layout/page-header";

import { ADVANCED_SEARCH_HREF } from "../finder-link";
import { answersFrom, openingStep, type QuizStep, takeRememberedStep } from "../quiz-flow";
import { getFinderQuiz } from "../server/actions";
import type { FinderQuizView } from "../server/finder-quiz";
import { FinderNav } from "./finder-nav";
import { FinderQuiz } from "./finder-quiz";
import { RightFitResults } from "./right-fit-results";

type RightFitProps = { quiz: FinderQuizView | null; countries: readonly string[]; ielts: number | null; savedIds: readonly string[] };

/** `visit` makes the quiz start again from the saved answers each time it's opened. */
type View = { name: "quiz" | "results"; step: QuizStep; visit: number };

/** Read once: the question the student left to update their profile. */
function rememberedStep(): QuizStep | null {
  try {
    return takeRememberedStep(window.sessionStorage);
  } catch {
    return null;
  }
}

/** "Find my right fit": the quiz until it's finished, then the results. */
export function RightFit({ quiz: initialQuiz, countries, ielts, savedIds }: RightFitProps) {
  const router = useRouter();
  const [quiz, setQuiz] = useState(initialQuiz);
  const [view, setView] = useState<View>(() => ({ name: initialQuiz?.completedAt ? "results" : "quiz", step: openingStep(initialQuiz, null), visit: 0 }));
  const top = useRef<HTMLDivElement>(null);
  const shown = useRef(view.name);

  // Back from the profile: open the question they left, with the saved answers and the new score.
  // Also runs when Next.js shows this page again without rebuilding it.
  useEffect(() => {
    const step = rememberedStep();
    if (!step) return;
    router.refresh();
    getFinderQuiz({})
      .then((result) => (result.ok ? result.data.quiz : initialQuiz))
      .catch(() => initialQuiz)
      .then((saved) => {
        setQuiz(saved);
        setView((current) => ({ name: "quiz", step: openingStep(saved, step), visit: current.visit + 1 }));
      });
  }, [initialQuiz, router]);

  // Quiz to results and back: start from the top of the new screen.
  useEffect(() => {
    if (shown.current === view.name) return;
    shown.current = view.name;
    top.current?.focus();
    window.scrollTo({ top: 0 });
  }, [view.name]);

  const edit = useCallback(() => setView((current) => ({ name: "quiz", step: "qualification", visit: current.visit + 1 })), []);
  const results = view.name === "results" && quiz;

  return (
    <>
      <div ref={top} tabIndex={-1} className="outline-none">
        {results ? (
          <PageHeader title="Your right-fit courses" description="Courses from our checked list that match your answers." />
        ) : (
          <PageHeader title="Find my right fit" description="Answer 8 quick questions and we'll show you courses that suit you. It takes about 2 minutes." />
        )}
      </div>
      <FinderNav>
        <Link href={ADVANCED_SEARCH_HREF}>Advanced search</Link>
      </FinderNav>
      {/* Room under the last button, so the floating chat button never covers it on a phone. */}
      <div className="mt-6 pb-16 lg:pb-0">
        {results ? (
          <RightFitResults answers={answersFrom(quiz)} savedIds={savedIds} onEdit={edit} onNotDone={edit} />
        ) : (
          <FinderQuiz
            key={view.visit}
            quiz={quiz}
            countries={countries}
            ielts={ielts}
            initialStep={view.step}
            onDone={(saved) => {
              setQuiz(saved);
              setView((current) => ({ ...current, name: "results" }));
            }}
          />
        )}
      </div>
    </>
  );
}
