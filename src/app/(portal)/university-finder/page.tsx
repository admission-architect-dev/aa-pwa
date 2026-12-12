import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { getOwnProfile } from "@/features/profiles/server/profile";
import { getSetting } from "@/features/settings/server/settings";
import { FinderSearch } from "@/features/university-finder/components/finder-search";
import { finderLinkFilters } from "@/features/university-finder/finder-link";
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

async function Finder({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const [countries, saved, profile, params] = await Promise.all([getSetting("uni.countries"), favouriteIds(user.id), getOwnProfile(user), searchParams]);
  const fromLink = finderLinkFilters(params, countries);
  // Preselect the level from the profile when there is one (the search still re-reads the profile itself).
  return <FinderSearch countries={countries} savedIds={saved} profileLevel={fromLink.level ?? profile.academic.targetLevel} initialCountries={fromLink.countries} />;
}

export default function UniversityFinderPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <>
      <PageHeader title="University finder" description="Matches come from our checked course list. Each one says why it's a Reach, Target or Safe choice." />
      <nav aria-label="Finder" className="mt-4 flex flex-wrap gap-2 text-sm">
        <Link href="/university-finder/saved" className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 font-bold text-brand no-underline hover:border-brand">Saved courses</Link>
        <Link href="/university-finder/shortlist" className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 font-bold text-brand no-underline hover:border-brand">My shortlist</Link>
      </nav>
      <div className="mt-6">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
          <Finder searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
