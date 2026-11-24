import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { ManagedProgramme } from "@/features/internships/components/internship-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Programme", description: "Applicants, interns, attendance and announcements." };

async function Content({ params }: { params: Promise<{ programmeId: string }> }) {
  const user = await requirePermission("internship:manage");
  const { programmeId } = await params;
  return <ManagedProgramme user={user} programmeId={programmeId} basePath="/admin/internships/programmes" />;
}

export default function Page(props: PageProps<"/admin/internships/programmes/[programmeId]">) {
  return (
    <>
      <PageHeader title="Programme" description="Applicants, interns, attendance and announcements." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
