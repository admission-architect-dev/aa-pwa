import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Forgot your password?",
  description: "Enter your email and we'll send you a reset link.",
};

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Forgot your password?</h1>
      <p className="mt-2 text-ink-muted">Enter your email and we&apos;ll send you a reset link.</p>
      <p className="mt-6 rounded-lg bg-canvas px-4 py-3 text-sm text-ink-muted">
        This page is planned but not built yet.
      </p>
    </>
  );
}
