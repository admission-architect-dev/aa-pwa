import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { StaffCareerReport } from "@/features/psychometric/components/career-views";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Career test result", description: "The student's latest career test result." };

async function Content({ params }: { params: Promise<{ studentId: string }> }) {
  const user = await requirePermission("booking:confirm");
  return <StaffCareerReport user={user} studentId={(await params).studentId} />;
}

export default function StudentCareerTestPage(props: PageProps<"/mentor/students/[studentId]/career-test">) {
  return (
    <>
      <PageHeader title="Career test result" description="The student's latest career test result." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Content params={props.params} />
      </Suspense>
    </>
  );
}
