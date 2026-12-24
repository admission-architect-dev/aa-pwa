import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { PageHeader } from "@/components/layout/page-header";
import { PracticeTestPreview } from "@/features/mock-engine/components/practice-test-preview";
import { getPracticeTestPreview } from "@/features/mock-engine/server/practice-tests";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Practice test preview", robots: { index: false } };

const UPLOADED: Record<string, string> = {
  created: "The file passed every check and is saved as a draft. Read it through before you publish it.",
  replaced: "The file passed every check and has replaced the earlier draft.",
  unchanged: "This file was already uploaded, so nothing has changed.",
};

type PreviewProps = Pick<PageProps<"/admin/question-bank/practice-tests/[formId]">, "params" | "searchParams">;

async function Preview({ params, searchParams }: PreviewProps) {
  await requirePermission("mock:publish");
  const [{ formId }, { upload }] = await Promise.all([params, searchParams]);
  const uploaded = typeof upload === "string" ? UPLOADED[upload] : undefined;
  const test = /^[0-9a-f-]{36}$/.test(formId) ? await getPracticeTestPreview(formId) : null;
  if (!test) notFound();
  return (
    <>
      <PageHeader title={test.title} description={`Preview with answers, for staff only. Form key: ${test.formKey}`} />
      {uploaded ? <div className="mt-4"><FormAlert tone="success">{uploaded}</FormAlert></div> : null}
      <PracticeTestPreview test={test} />
      <p className="mt-8"><Link href="/admin/question-bank/practice-tests">Back to practice tests</Link></p>
    </>
  );
}

export default function PracticeTestPreviewPage(props: PageProps<"/admin/question-bank/practice-tests/[formId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <Preview params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
