import type { Metadata } from "next";
import { Suspense } from "react";

import { GoogleSignInSection } from "@/features/auth/components/google-sign-in-section";
import { SignUpForm } from "@/features/auth/components/sign-up-form";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Start planning your admission in a few minutes.",
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function RegisterPage({ searchParams }: PageProps) {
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
