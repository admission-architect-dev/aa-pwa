import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { FormNotice } from "@/features/client-forms/components/form-notice";
import { StudentSignForm } from "@/features/client-forms/components/student-sign-form";
import { isReadyToSign, NOT_READY_MESSAGE } from "@/features/client-forms/readiness";
import { listOwnClientForms, prefillFor } from "@/features/client-forms/server/client-forms";
import { templateFor } from "@/features/client-forms/templates";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";

export const metadata: Metadata = { title: "Sign a form" };

async function SignForm({ params }: { params: Promise<{ templateKey: string }> }) {
  const user = await requireUser();
  const { templateKey } = await params;
  const template = templateFor(templateKey);
  if (!template || user.role !== "student") notFound();
  const existing = (await listOwnClientForms(user)).find((item) => item.templateKey === template.key)?.form;
  if (existing) redirect(`/documents/forms/signed/${existing.id}`);
  if (!isReadyToSign(template)) {
    return (
      <>
        <PageHeader title={template.title} description={`${template.formNumber}. ${template.summary}`} />
        <div className="mt-8">
          <FormNotice>{NOT_READY_MESSAGE}</FormNotice>
        </div>
      </>
    );
  }
  const { values, minor } = await prefillFor(user, template, getServerDeps().clock.now());
  return (
    <>
      <PageHeader title={template.title} description={`${template.formNumber}. ${template.summary}`} />
      <div className="mt-8">
        <StudentSignForm template={template} minor={minor} initialValues={values} />
      </div>
    </>
  );
}

export default function SignFormPage(props: PageProps<"/documents/forms/[templateKey]">) {
  return (
    <>
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <SignForm params={props.params} />
      </Suspense>
      <p className="mt-8">
        <Link href="/documents/forms">Back to forms</Link>
      </p>
    </>
  );
}
