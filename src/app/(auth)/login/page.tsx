import type { Metadata } from "next";

import { SignInForm } from "@/features/auth/components/sign-in-form";

export const metadata: Metadata = {
  title: "Log in",
  description: "Sign in to your Admission Architect account.",
};

export default function LoginPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Log in</h1>
      <p className="mt-2 mb-6 text-ink-muted">Sign in to your Admission Architect account.</p>
      <SignInForm />
    </>
  );
}
