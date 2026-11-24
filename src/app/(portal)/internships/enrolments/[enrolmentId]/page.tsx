import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { StudentEnrolment } from "@/features/internships/components/internship-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Your internship", description: "Tasks, progress and messages." };

async function Content({ params }: { params: Promise<{ enrolmentId: string }> }) {
  const user = await requireUser();
  const { enrolmentId } = await params;
  return <StudentEnrolment user={user} enrolmentId={enrolmentId} />;
}

export default function Page(props: PageProps<"/internships/enrolments/[enrolmentId]">) {
  return (
    <>
      <PageHeader title="Your internship" description="Tasks, progress and messages." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
