import type { Metadata } from "next";
import { Suspense } from "react";

import { ResetPasswordForm } from "@/features/auth/components/reset-password-form";

export const metadata: Metadata = {
  title: "Choose a new password",
  description: "Set a new password for your account.",
  // The URL carries a one-time token: keep it out of search results and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type ResetPasswordPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function TokenForm({ searchParams }: ResetPasswordPageProps) {
  const token = (await searchParams).token;
  return <ResetPasswordForm token={typeof token === "string" ? token : null} />;
}

export default function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Choose a new password</h1>
      <p className="mt-2 mb-6 text-ink-muted">Set a new password for your account.</p>
      <Suspense fallback={<p className="text-ink-muted">Loading…</p>}>
        <TokenForm searchParams={searchParams} />
      </Suspense>
    </>
  );
}
