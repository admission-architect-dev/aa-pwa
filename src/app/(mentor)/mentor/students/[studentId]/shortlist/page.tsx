import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ShortlistManager } from "@/features/university-finder/components/catalogue-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Student shortlist" };

async function Content({ params }: { params: Promise<{ studentId: string }> }) {
  const user = await requirePermission("booking:confirm");
  const { studentId } = await params;
  return <ShortlistManager user={user} studentId={studentId} />;
}

export default function StudentShortlistPage(props: PageProps<"/mentor/students/[studentId]/shortlist">) {
  return (
    <>
      <PageHeader title="Student shortlist" description="Turn the student's saved courses into the official shortlist, with your comments." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
