import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { StatusPill } from "@/components/ui/status-pill";
import { StartTestButton } from "@/features/mock-engine/components/test-runner";
import { EXAMS, FORM_MODES } from "@/features/mock-engine/constants/engine.constants";
import { listCatalogue } from "@/features/mock-engine/server/attempts";
import { getStats } from "@/features/mock-engine/server/grading";
import { requireUser } from "@/lib/auth/require";
import { getServerDeps } from "@/lib/server-deps";
import { DISPLAY_TIME_ZONE, formatDate } from "@/lib/time/format-date";

export const metadata: Metadata = {
  title: "Practice tests",
  description: "Timed tests with every answer explained.",
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: DISPLAY_TIME_ZONE });

async function Catalogue() {
  const user = await requireUser();
  const [items, stats] = await Promise.all([listCatalogue(user, getServerDeps().clock.now()), getStats(user)]);
  return (
    <div className="mt-8 flex flex-col gap-12">
      <section aria-labelledby="tests">
        <h2 id="tests" className="text-xl font-bold tracking-tight">Tests</h2>
        {items.length === 0 ? (
          <EmptyState title="No practice tests yet" description="They'll appear here as our team publishes them." />
        ) : (
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {items.map((item) => (
              <li key={item.id} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-5">
                <p className="text-sm font-semibold text-ink-muted">
                  {item.beta ? `${EXAMS[item.exam].label} · Practice test${item.free ? " · free" : ""}` : `${EXAMS[item.exam].label} · ${item.mode === "full" ? "Full test" : FORM_MODES[item.mode]} · ${item.minutes} min${item.free ? " · free" : ""}`}
                </p>
                <h3 className="text-lg font-bold">{item.title}</h3>
                {item.label ? <p><StatusPill tone="warning" className="whitespace-normal!">{item.label}</StatusPill></p> : null}
                {item.description ? <p className="text-ink-muted">{item.description}</p> : null}
                {item.accessUntil ? <p className="text-sm font-semibold">Your access ends on {formatDate(item.accessUntil)}.</p> : null}
                <p className="text-sm text-ink-muted">Sections: {item.sections.join(", ")}</p>
                <div className="mt-2">
                  {item.beta ? (
                    <Link href={`/mock-tests/${item.id}`} className="inline-flex min-h-11 items-center font-semibold">{item.openAttemptId ? "Resume your test" : item.access === "used" ? "Open your test" : "About this test and how to start"}</Link>
                  ) : item.openAttemptId ? (
                    <Link href={`/mock-tests/attempts/${item.openAttemptId}`} className="font-semibold">Resume your test</Link>
                  ) : item.access === "locked" ? (
                    <Link href="/payments" className="font-semibold">Unlock with premium practice tests</Link>
                  ) : item.access === "used" ? (
                    <span className="text-ink-muted">You&apos;ve used your free attempt.</span>
                  ) : (
                    <StartTestButton formId={item.id} label="Start" />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="progress">
        <h2 id="progress" className="text-xl font-bold tracking-tight">Your progress</h2>
        <p className="mt-1 text-sm text-ink-muted">Marks and estimates from our practice tests, not official results.</p>
        {stats.attempts.length === 0 ? (
          <p className="mt-3 text-ink-muted">Finish a test to see your progress.</p>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-line rounded-card border border-line bg-surface">
              {stats.attempts.slice().reverse().map((attempt) => (
                <li key={attempt.id}>
                  <Link href={`/mock-tests/attempts/${attempt.id}`} className="flex flex-wrap justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-canvas">
                    <span>
                      <span className="block font-semibold">{attempt.title}</span>
                      <span className="block text-sm text-ink-muted">{dateFormat.format(new Date(attempt.date))}</span>
                    </span>
                    <span className="font-semibold">{attempt.beta ? `${attempt.beta.score} out of ${attempt.beta.outOf}` : attempt.overall !== null ? `Estimated ${attempt.overall}` : attempt.sections.map((section) => section.scaled ?? "–").join(" / ")}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {stats.skills.length > 0 ? (
              <div className="mt-6">
                <h3 className="font-semibold">Accuracy by skill</h3>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {stats.skills.map((skill) => (
                    <li key={skill.tag} className="flex justify-between rounded-lg bg-surface px-3 py-2">
                      <span className="capitalize">{skill.tag.replace(/-/g, " ")}</span>
                      <span>{Math.round((skill.correct / skill.total) * 100)}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

export default function MockTestsPage() {
  return (
    <>
      <PageHeader title="Practice tests" description="Timed tests with every answer explained." />
      <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
        <Catalogue />
      </Suspense>
    </>
  );
}
