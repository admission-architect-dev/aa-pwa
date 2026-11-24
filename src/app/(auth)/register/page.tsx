import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonClassName } from "@/components/ui/button";
import { getEnv, studentSignUpOpen } from "@/config/env";
import { GoogleSignInSection } from "@/features/auth/components/google-sign-in-section";
import { SignUpForm } from "@/features/auth/components/sign-up-form";
import { SIGN_UP_CLOSED_MESSAGE, WAITLIST_HREF } from "@/features/auth/sign-up-status";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Start planning your admission in a few minutes.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function RegisterPage({ searchParams }: PageProps) {
  // The sign-up action refuses on the server too; this only avoids showing a form that can't work.
  if (!studentSignUpOpen(getEnv())) {
    return (
      <>
        <h1 className="text-2xl font-bold tracking-tight">Accounts open soon</h1>
        <p className="mt-2 mb-6 text-ink-muted">{SIGN_UP_CLOSED_MESSAGE}</p>
        <div className="flex flex-col gap-3">
          <Link href={WAITLIST_HREF} className={buttonClassName({ size: "lg" })}>
            Join the waitlist
          </Link>
          <p className="text-center text-sm text-ink-muted">
            Already have an account? <Link href="/login">Log in</Link>
          </p>
        </div>
      </>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Create your account</h1>
      <p className="mt-2 mb-6 text-ink-muted">Start planning your admission in a few minutes.</p>
      <Suspense fallback={null}>
        <GoogleSignInSection searchParams={searchParams} />
      </Suspense>
      <SignUpForm />
    </>
  );
}
