import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Choose a new password",
  description: "Set a new password for your account.",
};

export default function ResetPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Choose a new password</h1>
      <p className="mt-2 text-ink-muted">Set a new password for your account.</p>
      <p className="mt-6 rounded-lg bg-canvas px-4 py-3 text-sm text-ink-muted">
        This page is planned but not built yet.
      </p>
    </>
  );
}
