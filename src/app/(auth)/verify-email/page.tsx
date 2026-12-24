import type { Metadata } from "next";
import { Suspense } from "react";

import { VerifyEmailPanel } from "@/features/auth/components/verify-email-panel";
import { isSafeNextPath, loginPathFor } from "@/lib/auth/next-path";

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Confirm your email address to finish setting up your account.",
  // The URL carries a one-time token: keep it out of search results and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type VerifyEmailPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function TokenPanel({ searchParams }: VerifyEmailPageProps) {
  const { token, next } = await searchParams;
  return <VerifyEmailPanel token={typeof token === "string" ? token : null} loginHref={isSafeNextPath(next) ? loginPathFor(next) : "/login"} />;
}

export default function VerifyEmailPage({ searchParams }: VerifyEmailPageProps) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Verify your email</h1>
      <p className="mt-2 mb-6 text-ink-muted">Confirm your email address to finish setting up your account.</p>
      <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
        <TokenPanel searchParams={searchParams} />
      </Suspense>
    </>
  );
}
