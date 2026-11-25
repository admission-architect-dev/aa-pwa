import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { LearningSpaceView } from "@/features/lab/components/lab-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Learning space", description: "Your timetable, modules and live sessions." };

async function Content({ params }: { params: Promise<{ programmeId: string }> }) {
  const user = await requireUser();
  const { programmeId } = await params;
  return <LearningSpaceView user={user} programmeId={programmeId} sessionBase="/internships/lab/sessions" />;
}

export default function Page(props: PageProps<"/internships/lab/[programmeId]">) {
  return (
    <>
      <PageHeader title="Learning space" description="Your timetable, modules and live sessions." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
