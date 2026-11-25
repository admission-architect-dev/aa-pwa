import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "You're offline", robots: { index: false, follow: false } };

/** Shown by the service worker when a page can't load without a connection (SRD 5.6). */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-prose flex-col justify-center gap-4 px-4 py-10">
      <h1 className="text-2xl font-semibold">You&apos;re offline</h1>
      <p>This page needs a connection. Your mock test answers are kept on this device and sent when you&apos;re back online.</p>
      <p>
        <Link href="/" className="font-semibold text-brand-strong underline">
          Try again
        </Link>
      </p>
    </main>
  );
}
