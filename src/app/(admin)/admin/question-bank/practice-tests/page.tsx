import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { PracticeTestUpload } from "@/features/mock-engine/components/practice-test-upload";
import { listFormsForAdmin } from "@/features/mock-engine/server/authoring";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Practice tests", robots: { index: false } };

const STATUS: Record<string, string> = { draft: "Draft", live: "Published", retired: "Unpublished" };

async function PracticeTests() {
  await requirePermission("mock:publish");
  const tests = (await listFormsForAdmin()).filter((form) => form.beta);
  return (
    <div className="mt-6 flex flex-col gap-10">
      <section aria-labelledby="upload" className="rounded-card border border-line bg-surface p-5">
        <h2 id="upload" className="text-xl font-bold tracking-tight">Upload a test file</h2>
        <p className="mt-1 mb-4 text-ink-muted">We check the whole file and save it as a draft. Students see nothing until you publish it.</p>
        <PracticeTestUpload />
      </section>
      <section aria-labelledby="tests">
        <h2 id="tests" className="text-xl font-bold tracking-tight">Uploaded tests</h2>
        {tests.length === 0 ? (
          <p className="mt-3 text-ink-muted">None yet.</p>
        ) : (
          <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
            {tests.map((test) => (
              <li key={test.id}>
                <Link href={`/admin/question-bank/practice-tests/${test.id}`} className="flex flex-wrap justify-between gap-3 px-4 py-3">
                  <span><span className="block font-semibold">{test.title}</span><span className="block text-sm text-ink-muted">{test.formKey}</span></span>
                  <span className="text-right"><span className="block font-semibold">{STATUS[test.status]}</span><span className="block text-sm text-ink-muted">{test.checked ? "Checked by a teacher" : "Not checked yet"}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p><Link href="/admin/question-bank">Back to the question bank</Link></p>
    </div>
  );
}

export default function PracticeTestsPage() {
  return (
    <>
      <PageHeader title="Practice tests" description="AI-written tests for IELTS, SAT, GRE, GMAT, UCAT and LNAT. Upload, read through, publish, and record a teacher's check." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <PracticeTests />
      </Suspense>
    </>
  );
}
