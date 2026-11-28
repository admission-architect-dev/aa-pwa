import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { SignedFormView } from "@/features/client-forms/components/signed-form-page";
import { requirePermission } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Client form" };

async function Form({ params }: { params: Promise<{ formId: string }> }) {
  const user = await requirePermission("document:manage");
  const { formId } = await params;
  return <SignedFormView user={user} formId={formId} />;
}

export default function AdminClientFormPage(props: PageProps<"/admin/client-forms/[formId]">) {
  return (
    <>
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Form params={props.params} />
      </Suspense>
      <p className="mt-8">
        <Link href="/admin/client-forms">Back to client forms</Link>
      </p>
    </>
  );
}
