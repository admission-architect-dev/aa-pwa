import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { LearningSpaceView } from "@/features/lab/components/lab-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Learning space", description: "Modules and live sessions for this programme." };

async function Content({ params }: { params: Promise<{ programmeId: string }> }) {
  const user = await requireUser();
  const { programmeId } = await params;
  return <LearningSpaceView user={user} programmeId={programmeId} sessionBase="/partner/lab/sessions" />;
}

export default function Page(props: PageProps<"/partner/programmes/[programmeId]/lab">) {
  return (
    <>
      <PageHeader title="Learning space" description="Modules and live sessions for this programme." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
