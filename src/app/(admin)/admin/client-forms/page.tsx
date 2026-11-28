import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { STATUS_LABEL } from "@/features/client-forms/components/status";
import { type FormListItem, listClientFormsForStaff } from "@/features/client-forms/server/client-forms";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Client forms" };

function FormList({ forms, empty }: { forms: FormListItem[]; empty: string }) {
  if (!forms.length) return <p className="mt-3 text-ink-muted">{empty}</p>;
  return (
    <ul className="mt-3 flex flex-col gap-2">
      {forms.map((form) => (
        <li key={form.id} className="flex flex-wrap items-baseline justify-between gap-2 rounded-card border border-line bg-surface p-3">
          <Link href={`/admin/client-forms/${form.id}`} className="font-semibold text-brand-strong underline">
            {form.studentName}: {form.title}
          </Link>
          <span className="text-sm text-ink-muted">{STATUS_LABEL[form.status]}</span>
        </li>
      ))}
    </ul>
  );
}

/** R100: agreements waiting for an Admission Architect countersignature, then recent forms. */
async function Forms() {
  await requirePermission("document:manage");
  const { awaiting, recent } = await listClientFormsForStaff();
  return (
    <>
      <section aria-labelledby="awaiting" className="mt-8">
        <h2 id="awaiting" className="text-xl font-bold">
          Waiting for your countersignature ({awaiting.length})
        </h2>
        <FormList forms={awaiting} empty="Nothing to countersign." />
      </section>
      <section aria-labelledby="recent" className="mt-10">
        <h2 id="recent" className="text-xl font-bold">
          Recently signed
        </h2>
        <FormList forms={recent} empty="No signed forms yet." />
      </section>
    </>
  );
}

export default function AdminClientFormsPage() {
  return (
    <>
      <PageHeader title="Client forms" description="Consent forms and service agreements signed in the app." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Forms />
      </Suspense>
    </>
  );
}
