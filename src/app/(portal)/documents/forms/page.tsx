import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { STATUS_LABEL } from "@/features/client-forms/components/status";
import { listGuardianClientForms, listOwnClientForms } from "@/features/client-forms/server/client-forms";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = {
  title: "Forms to sign",
  description: "Sign your consent form and service agreement in the app.",
};

/** R100: students sign their client forms here; parents see their child's forms. */
async function Forms() {
  const user = await requireUser();
  if (user.role === "parent") {
    const forms = await listGuardianClientForms(user);
    if (!forms.length) return <p className="mt-6 text-ink-muted">Nothing to sign yet. Forms appear here after your child signs them.</p>;
    return (
      <ul className="mt-6 flex flex-col gap-3">
        {forms.map((form) => (
          <li key={form.id} className="rounded-card border border-line bg-surface p-4">
            <p className="font-semibold">
              {form.title}: {form.studentName}
            </p>
            <p className="text-ink-muted">{STATUS_LABEL[form.status]}</p>
            <Link href={`/documents/forms/signed/${form.id}`} className="font-semibold text-brand-strong underline">
              {form.status === "awaiting_guardian" ? "Read and sign" : "View"}
            </Link>
          </li>
        ))}
      </ul>
    );
  }
  if (user.role !== "student") return <p className="mt-6 text-ink-muted">Only students and their parents sign client forms.</p>;
  const forms = await listOwnClientForms(user);
  return (
    <>
    <ul className="mt-6 flex flex-col gap-3">
      {forms.map((item) => (
        <li key={item.templateKey} className="rounded-card border border-line bg-surface p-4">
          <p className="text-sm text-ink-muted">{item.formNumber}</p>
          <p className="text-lg font-semibold">{item.title}</p>
          <p className="text-ink-muted">{item.summary}</p>
          <p className="mt-2 font-medium">{item.form ? STATUS_LABEL[item.form.status] : "Not signed yet"}</p>
          <Link
            href={item.form ? `/documents/forms/signed/${item.form.id}` : `/documents/forms/${item.templateKey}`}
            className="mt-1 inline-flex min-h-11 items-center font-bold text-link underline"
          >
            {item.form ? "View signed form" : "Fill in and sign"}
          </Link>
        </li>
      ))}
    </ul>
    {/* Students reach this page from Documents; parents have no Documents page, so no back link. */}
    <p className="mt-8">
      <Link href="/documents" className="inline-flex min-h-11 items-center gap-1 font-semibold text-link underline">
        <span aria-hidden="true">←</span> Back to documents
      </Link>
    </p>
    </>
  );
}

export default function ClientFormsPage() {
  return (
    <>
      <PageHeader title="Forms to sign" description="Read, fill in and sign these forms in the app. Your signature here counts the same as signing on paper." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Forms />
      </Suspense>
    </>
  );
}
