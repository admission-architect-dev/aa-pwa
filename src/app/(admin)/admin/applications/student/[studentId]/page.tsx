import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ApplicationList } from "@/features/applications/components/application-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Student applications", description: "Track this student's applications and approve their documents." };

async function Content({ params }: { params: Promise<{ studentId: string }> }) {
  const user = await requirePermission("application:manage");
  const { studentId } = await params;
  return <ApplicationList user={user} studentId={studentId} detailBasePath="/admin/applications" showCalendar={false} />;
}

export default function Page(props: PageProps<"/admin/applications/student/[studentId]">) {
  return (
    <>
      <PageHeader title="Student applications" description="Track this student's applications and approve their documents." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
