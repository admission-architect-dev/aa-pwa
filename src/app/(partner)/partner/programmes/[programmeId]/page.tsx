import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ManagedProgramme } from "@/features/internships/components/internship-views";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Programme", description: "Applicants, interns, attendance and announcements." };

async function Content({ params }: { params: Promise<{ programmeId: string }> }) {
  const user = await requireUser(); // the partner layout limits this area to partner accounts
  const { programmeId } = await params;
  return <ManagedProgramme user={user} programmeId={programmeId} basePath="/partner/programmes" />;
}

export default function Page(props: PageProps<"/partner/programmes/[programmeId]">) {
  return (
    <>
      <PageHeader title="Programme" description="Applicants, interns, attendance and announcements." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
