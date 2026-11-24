import type { Metadata } from "next";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { CourseCard } from "@/features/university-finder/components/course-card";
import { studentShortlist } from "@/features/university-finder/server/universities";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "My shortlist" };

async function Shortlist() {
  const user = await requireUser();
  const entries = await studentShortlist(user.id, getServerDeps().clock.now());
  if (entries.length === 0) return <EmptyState title="No shortlist yet" description="Your counsellor builds this from your saved courses after a session." />;
  return (
    <>
      <p className="flex gap-4 text-sm">
        <a href="/api/v1/universities/shortlist-export?format=csv" className="font-semibold text-brand-strong underline">Download for Excel</a>
        <a href="/api/v1/universities/shortlist-export?format=pdf" className="font-semibold text-brand-strong underline">Download PDF</a>
      </p>
      <ul className="mt-3 flex flex-col gap-3">
        {entries.map((entry) => (
          <li key={entry.course.courseId}>
            <CourseCard course={entry.course}>
              {entry.comment ? <p className="w-full rounded-lg bg-brand-soft p-3 text-sm"><span className="font-semibold">Counsellor: </span>{entry.comment}</p> : null}
            </CourseCard>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function ShortlistPage() {
  return (
    <>
      <PageHeader title="My shortlist" description="The courses your counsellor recommends, with their comments." />
      <div className="mt-6">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
          <Shortlist />
        </Suspense>
      </div>
    </>
  );
}
