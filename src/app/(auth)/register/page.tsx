import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create your account",
  description: "Start planning your admission in a few minutes.",
};

export default function RegisterPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Create your account</h1>
      <p className="mt-2 text-ink-muted">Start planning your admission in a few minutes.</p>
      <p className="mt-6 rounded-lg bg-canvas px-4 py-3 text-sm text-ink-muted">
        This page is planned but not built yet.
      </p>
    </>
  );
}
