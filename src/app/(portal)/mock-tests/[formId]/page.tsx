import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { isWaitingForParent } from "@/features/auth/components/needs-approval";
import { PracticeTestIntro } from "@/features/mock-engine/components/practice-test-intro";
import { getPracticeTestPage } from "@/features/mock-engine/server/practice-tests";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Practice test", robots: { index: false } };

async function PracticeTest({ params }: { params: Promise<{ formId: string }> }) {
  const user = await requireUser();
  const { formId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(formId)) notFound();
  const test = await getPracticeTestPage(user, formId, getServerDeps().clock.now());
  if (!test) notFound();
  return (
    <>
      <PageHeader title={test.title} />
      <PracticeTestIntro test={test} waitingForParent={isWaitingForParent(user.status)} />
      <p className="mt-8"><Link href="/mock-tests">Back to practice tests</Link></p>
    </>
  );
}

export default function PracticeTestPage(props: PageProps<"/mock-tests/[formId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <PracticeTest params={props.params} />
    </Suspense>
  );
}
