import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { certificateIdSchema } from "@/features/internships/schemas/certificate.schema";

export const metadata: Metadata = {
  title: "Certificate check",
  description: "Check that an Admission Architect certificate is genuine.",
  robots: { index: false, follow: true },
};

export default function VerifyCertificatePage(
  props: PageProps<"/verify/[certificateId]">,
) {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader
        title="Certificate check"
        description="Check that an Admission Architect certificate is genuine."
      />
      <Suspense
        fallback={
          <p role="status" className="mt-8 text-ink-muted">
            Checking certificate…
          </p>
        }
      >
        <CertificateResult params={props.params} />
      </Suspense>
    </div>
  );
}

type CertificateResultProps = {
  params: Promise<{ certificateId: string }>;
};

async function CertificateResult({ params }: CertificateResultProps) {
  const { certificateId } = await params;
  const parsed = certificateIdSchema.safeParse(certificateId);
  if (!parsed.success) notFound();

  // The certificate lookup endpoint is not defined yet, so we cannot say
  // whether this certificate is valid. Do not show a "valid" result here.
  return (
    <EmptyState
      title="Checking isn't available yet"
      description={`We can't check certificate ${parsed.data} online yet. Contact our team with this ID to confirm it.`}
    />
  );
}
