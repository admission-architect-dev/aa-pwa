import type { Metadata } from "next";

import { SignUpForm } from "@/features/auth/components/sign-up-form";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Start planning your admission in a few minutes.",
};

export default function RegisterPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Create your account</h1>
      <p className="mt-2 mb-6 text-ink-muted">Start planning your admission in a few minutes.</p>
      <SignUpForm />
    </>
  );
}
