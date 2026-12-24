import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { TutorWorkspace } from "@/features/test-prep-tutor/components/tutor-workspace";
import { tutorStart } from "@/features/test-prep-tutor/constants/tutor.constants";
import { tutorAllowance } from "@/features/test-prep-tutor/server/tutor";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = {
  title: "AI tutor",
  description: "Practice questions and explanations for IELTS, GRE, GMAT, SAT, LNAT and UCAT.",
};

async function Tutor({ searchParams }: Pick<PageProps<"/test-prep">, "searchParams">) {
  const user = await requireUser();
  const { exam, section } = await searchParams;
  const start = tutorStart(exam, section);
  const allowance = await tutorAllowance(user.id, getServerDeps().clock.now());
  return <TutorWorkspace key={`${start.exam}:${start.section}`} initialAllowance={allowance} start={start} />;
}

export default function TestPrepPage({ searchParams }: PageProps<"/test-prep">) {
  return (
    <>
      <PageHeader title="AI tutor" description="Practice questions with explanations, and answers to your test-prep questions, for IELTS, GRE, GMAT, SAT, LNAT and UCAT." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Tutor searchParams={searchParams} />
      </Suspense>
    </>
  );
}
