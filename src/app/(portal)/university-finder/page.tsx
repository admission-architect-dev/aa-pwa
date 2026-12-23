import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { PageHeader } from "@/components/layout/page-header";
import { getOwnProfile } from "@/features/profiles/server/profile";
import { getSetting } from "@/features/settings/server/settings";
import { FinderNav } from "@/features/university-finder/components/finder-nav";
import { FinderSearch } from "@/features/university-finder/components/finder-search";
import { RightFit } from "@/features/university-finder/components/right-fit";
import { finderLinkFilters, opensAdvancedSearch } from "@/features/university-finder/finder-link";
import { savedIelts } from "@/features/university-finder/quiz-flow";
import { getFinderQuiz } from "@/features/university-finder/server/actions";
import { favouriteIds } from "@/features/university-finder/server/universities";
import { requireUser } from "@/lib/auth/require";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "University finder",
  description:
    "Search universities and courses that fit your grades, budget and plans. Each match from our checked course list says why it's a Reach, Target or Safe choice.",
  path: "/university-finder",
  noindex: true,
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The quiz or its results; the form ("Advanced search") for `?view=advanced` and links with filters. */
async function Finder({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  const [countries, saved, profile, params] = await Promise.all([getSetting("uni.countries"), favouriteIds(user.id), getOwnProfile(user), searchParams]);
  if (opensAdvancedSearch(params)) {
    const fromLink = finderLinkFilters(params, countries);
    return (
      <>
        <PageHeader title="University finder: Advanced search" description="Matches come from our checked course list. Each one says why it's a Reach, Target or Safe choice." />
        <FinderNav>
          <Link href="/university-finder">Help me choose instead</Link>
        </FinderNav>
        <div className="mt-6">
          {/* Preselect the level from the profile when there is one (the search still re-reads the profile itself). */}
          <FinderSearch countries={countries} savedIds={saved} profileLevel={fromLink.level ?? profile.academic.targetLevel} initialCountries={fromLink.countries} />
        </div>
      </>
    );
  }
  const quiz = await getFinderQuiz({});
  if (!quiz.ok) return <FormAlert tone="error">We couldn&apos;t open your quiz just now. Please refresh the page to try again.</FormAlert>;
  return <RightFit quiz={quiz.data.quiz} countries={countries} ielts={savedIelts(profile.testScores)} savedIds={saved} />;
}

export default function UniversityFinderPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
      <Finder searchParams={searchParams} />
    </Suspense>
  );
}
