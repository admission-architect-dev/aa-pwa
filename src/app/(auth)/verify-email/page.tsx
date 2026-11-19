import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Confirm your email address to finish setting up your account.",
};

export default function VerifyEmailPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Verify your email</h1>
      <p className="mt-2 text-ink-muted">Confirm your email address to finish setting up your account.</p>
      <p className="mt-6 rounded-lg bg-canvas px-4 py-3 text-sm text-ink-muted">
        This page is planned but not built yet.
      </p>
    </>
  );
}
