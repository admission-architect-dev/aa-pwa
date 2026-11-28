import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SignedFormView } from "@/features/client-forms/components/signed-form-page";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Signed form" };

async function Form({ params }: { params: Promise<{ formId: string }> }) {
  const user = await requireUser();
  const { formId } = await params;
  return <SignedFormView user={user} formId={formId} />;
}

export default function SignedFormPage(props: PageProps<"/documents/forms/signed/[formId]">) {
  return (
    <>
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Form params={props.params} />
      </Suspense>
      <p className="mt-8">
        <Link href="/documents/forms">Back to forms</Link>
      </p>
    </>
  );
}
