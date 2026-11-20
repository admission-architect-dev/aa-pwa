import type { Metadata } from "next";
import { Suspense } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { GuardianConsentPanel } from "@/features/auth/components/guardian-consent-panel";

export const metadata: Metadata = {
  title: "Guardian consent",
  description: "A parent or guardian confirms consent for a student under 18.",
  // The URL carries a one-time token: keep it out of search results and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function Consent({ searchParams }: PageProps) {
  const token = (await searchParams).token;
  if (typeof token !== "string" || token.length < 20) {
    return <FormAlert tone="error">This link is incomplete. Open the link from the email again.</FormAlert>;
  }
  return <GuardianConsentPanel token={token} />;
}

/** AUTH-08: the page the guardian's email links to. */
export default function GuardianConsentPage({ searchParams }: PageProps) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Guardian consent</h1>
      <div className="mt-6">
        <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
          <Consent searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
