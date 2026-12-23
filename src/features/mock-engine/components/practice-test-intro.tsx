import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { NeedsApprovalNote } from "@/features/auth/components/needs-approval";
import { StartSpeakingButton } from "@/features/speaking-ai/components/speaking-controls";

import { BETA_LABEL } from "../constants/engine.constants";
import type { PracticeTestPage } from "../server/practice-tests";
import { StartTestButton } from "./test-runner";

/** A beta test's own page: what to know before starting, then each half with its start, resume or result link. */
export function PracticeTestIntro({ test, waitingForParent }: { test: PracticeTestPage; waitingForParent: boolean }) {
  const { exam, speaking } = test;
  return (
    <div className="mt-3 flex flex-col gap-8">
      <p><StatusPill tone="warning" className="whitespace-normal!">{BETA_LABEL}</StatusPill></p>
      <section aria-labelledby="before" className="rounded-card border border-line bg-surface p-5">
        <h2 id="before" className="text-xl font-bold tracking-tight">Before you start</h2>
        <ul className="mt-3 flex list-disc flex-col gap-2 pl-5">
          <li><strong>Reading:</strong> {test.minutes.reading} minutes.</li>
          <li><strong>Writing:</strong> {test.minutes.writing} minutes, straight after Reading. There&apos;s no break.</li>
          <li><strong>Speaking:</strong> 11 to 14 minutes. You start it separately, from this page.</li>
          <li><strong>One attempt only.</strong> It&apos;s free.</li>
          <li>Writing and Speaking are marked by AI, so their bands are estimates.</li>
          <li>If you close the page or lose your internet, your answers are kept and the clock keeps running. Answers typed offline count only if you reconnect before the time ends.</li>
          <li>There&apos;s no Listening in this test, so there&apos;s no overall band.</li>
        </ul>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="reading-writing" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
          <h2 id="reading-writing" className="text-lg font-bold">Reading and Writing</h2>
          <p className="text-ink-muted">{test.minutes.reading + test.minutes.writing} minutes in one go. A computer works best.</p>
          <div className="mt-auto">
            {!exam ? (
              <StartTestButton formId={test.id} label="Start Reading and Writing" />
            ) : (
              <Link href={`/mock-tests/attempts/${exam.attemptId}`} className={buttonClassName()}>{exam.status === "in_progress" ? "Resume: the clock is running" : "See your results"}</Link>
            )}
          </div>
        </section>
        <section aria-labelledby="speaking" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
          <h2 id="speaking" className="text-lg font-bold">Speaking</h2>
          <p className="text-ink-muted">Parts 1, 2 and 3. You need a microphone. Recordings are deleted after 90 days.</p>
          <div className="mt-auto">
            {!speaking || speaking.status === "failed" ? (
              <>
                {speaking ? <p className="mb-2 text-sm">We couldn&apos;t score your last try, so it doesn&apos;t count.</p> : null}
                <StartSpeakingButton mode="full" formId={test.id} label={speaking ? "Try Speaking again" : "Start Speaking"} disabled={waitingForParent} describedBy={waitingForParent ? "speaking-approval" : undefined} />
                {waitingForParent ? <NeedsApprovalNote id="speaking-approval" className="mt-2" /> : null}
              </>
            ) : (
              <Link href={`/speaking/${speaking.attemptId}`} className={buttonClassName()}>{speaking.status === "recording" ? "Resume Speaking" : "See your results"}</Link>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
