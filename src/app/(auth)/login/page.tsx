import type { Metadata } from "next";
import { Suspense } from "react";

import { getEnv, studentSignUpOpen } from "@/config/env";
import { GoogleSignInSection } from "@/features/auth/components/google-sign-in-section";
import { SignInForm } from "@/features/auth/components/sign-in-form";

export const metadata: Metadata = {
  title: "Log in",
  description: "Sign in to your Admission Architect account.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function LoginPage({ searchParams }: PageProps) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Log in</h1>
      <p className="mt-2 mb-6 text-ink-muted">Sign in to your Admission Architect account.</p>
      <Suspense fallback={null}>
        <GoogleSignInSection searchParams={searchParams} />
      </Suspense>
      <SignInForm signUpOpen={studentSignUpOpen(getEnv())} />
    </>
  );
}
