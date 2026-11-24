import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { VerifyResult } from "@/features/internships/components/verify-result";
import { certificateIdSchema } from "@/features/internships/schemas/certificate.schema";

export const metadata: Metadata = {
  title: "Certificate check",
  description: "Check that an Admission Architect certificate is genuine.",
  robots: { index: false, follow: true },
  referrer: "no-referrer",
};

async function Result({ params }: { params: Promise<{ certificateId: string }> }) {
  const parsed = certificateIdSchema.safeParse((await params).certificateId);
  if (!parsed.success) notFound();
  return <VerifyResult code={parsed.data} />;
}

/** VINT-07: universities check a certificate without signing in (QR and printed link land here). */
export default function VerifyCertificatePage(props: PageProps<"/verify/[certificateId]">) {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="Certificate check" description="Check that an Admission Architect certificate is genuine." />
      <Suspense fallback={<p role="status" className="mt-8 text-ink-muted">Checking certificate…</p>}>
        <Result params={props.params} />
      </Suspense>
    </div>
  );
}
