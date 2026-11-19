import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Guardian consent",
  description: "A parent or guardian confirms consent for a student under 18.",
};

export default function GuardianConsentPage() {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">Guardian consent</h1>
      <p className="mt-2 text-ink-muted">A parent or guardian confirms consent for a student under 18.</p>
      <p className="mt-6 rounded-lg bg-canvas px-4 py-3 text-sm text-ink-muted">
        This page is planned but not built yet.
      </p>
    </>
  );
}
