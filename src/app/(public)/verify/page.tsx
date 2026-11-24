import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { certificateIdSchema } from "@/features/internships/schemas/certificate.schema";

export const metadata: Metadata = {
  title: "Verify a certificate",
  description: "Check that an Admission Architect certificate is genuine.",
  robots: { index: false, follow: true },
};

async function Lookup({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const code = (await searchParams).code;
  const parsed = typeof code === "string" ? certificateIdSchema.safeParse(code.replace(/\s+/g, "")) : null;
  if (parsed?.success) redirect(`/verify/${parsed.data}`);
  return (
    <form method="get" className="mt-6 flex max-w-xl flex-wrap items-end gap-3">
      <label className="flex flex-1 flex-col gap-1.5 text-sm font-semibold">
        Certificate ID
        <input name="code" required minLength={26} maxLength={40} autoComplete="off" className="min-h-11 rounded-lg border border-line-strong bg-surface px-3 text-base uppercase" />
      </label>
      <button type="submit" className="min-h-11 rounded-lg bg-brand px-4 font-semibold text-on-brand">
        Check
      </button>
      {parsed && !parsed.success ? <p className="w-full text-sm font-medium text-danger">That isn&apos;t a certificate ID. It has 26 letters and numbers.</p> : null}
    </form>
  );
}

/** VINT-07: enter the ID printed on the certificate. */
export default function VerifyPage(props: PageProps<"/verify">) {
  return (
    <div className="mx-auto max-w-content px-4 py-10 sm:px-6">
      <PageHeader title="Verify a certificate" description="Enter the 26-character certificate ID printed on the certificate." />
      <Suspense fallback={null}>
        <Lookup searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
