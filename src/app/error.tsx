"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

type ErrorPageProps = {
  error: unknown;
  /** Re-fetches and re-renders the segment (Next.js 16.4 docs prefer this over `reset`). */
  retry: () => void;
};

function digestOf(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string") {
    return error.digest;
  }
  return null;
}

/**
 * Root error boundary. Shows a safe message and the server's error reference
 * (digest), never the error text or a stack trace.
 */
export default function ErrorPage({ error, retry }: ErrorPageProps) {
  const digest = digestOf(error);

  useEffect(() => {
    // Replace with the error reporting service (Sentry, SRD 2.1) when it is set up.
    console.error(error);
  }, [error]);

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center px-4 text-center"
    >
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="mt-3 text-ink-muted">
        We couldn&apos;t load this page. Please try again. If it keeps happening, contact support and quote the
        reference below.
      </p>
      {digest ? <p className="mt-3 font-mono text-sm text-ink-muted">Reference: {digest}</p> : null}
      <Button className="mt-6" onClick={() => retry()}>
        Try again
      </Button>
    </main>
  );
}
