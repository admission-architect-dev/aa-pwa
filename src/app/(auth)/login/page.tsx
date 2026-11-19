import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Log in",
  description: "Sign in to your Admission Architect account.",
};

export default function LoginPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Log in</h1>
      <p className="mt-2 text-ink-muted">Sign in to your Admission Architect account.</p>
      <p className="mt-6 rounded-lg bg-canvas px-4 py-3 text-sm text-ink-muted">
        This page is planned but not built yet.
      </p>
    </>
  );
}
