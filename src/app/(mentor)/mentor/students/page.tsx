import type { Metadata } from "next";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { listMentorStudents } from "@/features/bookings/server/booking-queries";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Students", description: "Students you are mentoring." };

async function Students() {
  const user = await requirePermission("booking:confirm");
  const students = await listMentorStudents(user);
  if (students.length === 0) return <EmptyState title="No students yet" description="Students appear here after they book a session with you." />;
  return (
    <ul className="mt-6 divide-y divide-line overflow-hidden rounded-[22px] border border-line bg-surface">
      {students.map((student) => (
        <li key={student.id}>
          <a href={`/mentor/students/${student.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
            <span className="font-bold">{student.name}</span>
            <span className="text-sm text-ink-muted">{student.sessions} session{student.sessions === 1 ? "" : "s"}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export default function MentorStudentsPage() {
  return (
    <>
      <PageHeader title="Students" description="Students you are mentoring." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Students />
      </Suspense>
    </>
  );
}
