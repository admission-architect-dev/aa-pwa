"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Longest wait a browser timer allows; anything later waits for the next visit. */
const MAX_DELAY_MS = 2_147_000_000;

/**
 * Re-renders the page from the server when a time passes (e.g. the video call opening), so a
 * page left open switches state without a manual reload. The server still decides the state.
 */
export function RefreshAt({ at }: { at: string }) {
  const router = useRouter();
  useEffect(() => {
    const delay = Date.parse(at) - Date.now();
    if (!Number.isFinite(delay) || delay < 0 || delay > MAX_DELAY_MS) return;
    const timer = window.setTimeout(() => router.refresh(), delay + 1_000);
    return () => window.clearTimeout(timer);
  }, [at, router]);
  return null;
}
