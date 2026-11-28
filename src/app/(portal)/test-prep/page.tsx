import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { TutorWorkspace } from "@/features/test-prep-tutor/components/tutor-workspace";
import { tutorAllowance } from "@/features/test-prep-tutor/server/tutor";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = {
  title: "AI tutor",
  description: "Practice questions and explanations for IELTS, GRE, GMAT, SAT, LNAT and UCAT.",
};

async function Tutor() {
  const user = await requireUser();
  const allowance = await tutorAllowance(user.id, getServerDeps().clock.now());
  return <TutorWorkspace initialAllowance={allowance} />;
}

export default function TestPrepPage() {
  return (
    <>
      <PageHeader title="AI tutor" description="Practice questions with explanations, and answers to your test-prep questions, for IELTS, GRE, GMAT, SAT, LNAT and UCAT." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Tutor />
      </Suspense>
    </>
  );
}
