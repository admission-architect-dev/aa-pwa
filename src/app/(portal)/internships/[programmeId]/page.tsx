import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { StudentProgramme } from "@/features/internships/components/internship-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Internship programme", description: "What you'll do, when, and how to apply." };

async function Content({ params }: { params: Promise<{ programmeId: string }> }) {
  const user = await requireUser();
  const { programmeId } = await params;
  return <StudentProgramme user={user} programmeId={programmeId} />;
}

export default function Page(props: PageProps<"/internships/[programmeId]">) {
  return (
    <>
      <PageHeader title="Internship programme" description="What you'll do, when, and how to apply." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
