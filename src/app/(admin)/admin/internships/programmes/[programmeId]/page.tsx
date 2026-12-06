import type { Metadata } from "next";
import { Suspense } from "react";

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
      <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
