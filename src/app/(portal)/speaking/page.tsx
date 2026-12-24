import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { SpeakingOptions } from "@/features/speaking-ai/components/speaking-options";
import { listOwnSpeaking, showFullSpeaking } from "@/features/speaking-ai/server/speaking";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";
import { DISPLAY_TIME_ZONE } from "@/lib/time/format-date";

export const metadata: Metadata = {
  title: "Speaking practice",
  description: "Practise IELTS Speaking and get an estimated band with feedback.",
};

const STATUS: Record<string, string> = { recording: "Not finished", queued: "Being scored", transcribing: "Being scored", scoring: "Being scored", done: "Scored", failed: "Couldn't be scored", no_score: "Not enough speech" };
const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: DISPLAY_TIME_ZONE });

async function Speaking() {
  const user = await requireUser();
  const [attempts, showFull] = await Promise.all([listOwnSpeaking(user), showFullSpeaking(user, getServerDeps().clock.now())]);
  return (
    <div className="mt-6 flex flex-col gap-10">
      <SpeakingOptions showFull={showFull} />
      <p className="text-sm text-ink-muted">
        Scores are estimates from our AI, not official IELTS results. Pronunciation is an indicative estimate. Recordings are deleted after 90 days.
      </p>
      {attempts.length > 0 ? (
        <section aria-labelledby="history">
          <h2 id="history" className="text-xl font-bold tracking-tight">Your tests</h2>
          <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
            {attempts.map((attempt) => (
              <li key={attempt.id}>
                <Link href={`/speaking/${attempt.id}`} className="flex flex-wrap justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
                  <span>{attempt.beta ? "Practice test (beta)" : attempt.mode === "full" ? "Full test" : "Part 2"} · {dateFormat.format(new Date(attempt.createdAt))}</span>
                  <span className="font-semibold">{attempt.overall !== null ? `Estimated band ${attempt.overall}` : STATUS[attempt.status]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export default function SpeakingPage() {
  return (
    <>
      <PageHeader title="Speaking practice" description="Practise IELTS Speaking and get an estimated band with feedback." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Speaking />
      </Suspense>
    </>
  );
}
