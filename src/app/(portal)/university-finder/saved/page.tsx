import type { Metadata } from "next";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { RemoveFavouriteButton } from "@/features/university-finder/components/catalogue-forms";
import { CourseCard } from "@/features/university-finder/components/course-card";
import { MAX_FAVOURITES } from "@/features/university-finder/constants/university.constants";
import { listFavourites } from "@/features/university-finder/server/universities";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Saved courses" };

async function Saved() {
  const user = await requireUser();
  const courses = await listFavourites(user.id, getServerDeps().clock.now());
  if (courses.length === 0) return <EmptyState title="Nothing saved yet" description="Save courses from the university finder to compare them here." />;
  return (
    <>
      <p className="text-sm text-ink-muted">{courses.length} of {MAX_FAVOURITES}. Your counsellor can see these when building your shortlist.</p>
      <ul className="mt-3 flex flex-col gap-3">
        {courses.map((course) => (
          <li key={course.courseId}>
            <CourseCard course={course}>
              <RemoveFavouriteButton courseId={course.courseId} />
            </CourseCard>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function SavedCoursesPage() {
  return (
    <>
      <PageHeader title="Saved courses" description="Courses you saved from the finder." />
      <div className="mt-6">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
          <Saved />
        </Suspense>
      </div>
    </>
  );
}
