import Link from "next/link";

import { buttonClassName } from "@/components/ui/button";
import { StatusPill } from "@/components/ui/status-pill";
import { NeedsApprovalNote } from "@/features/auth/components/needs-approval";
import { StartSpeakingButton } from "@/features/speaking-ai/components/speaking-controls";

import type { ExamKey } from "../constants/engine.constants";
import type { PracticeTestPage } from "../server/practice-tests";
import { SoundCheckStart } from "./sound-check";
import { StartTestButton } from "./test-runner";

/** How this test differs from the real one, where the real one adapts to the student. */
const ADAPTIVE: Partial<Record<ExamKey, string>> = {
  SAT: "The real test changes the second part to match your level. This one gives everybody the same questions.",
  GRE: "The real test changes the second part to match your level. This one gives everybody the same questions.",
  GMAT: "The real test chooses each question to match your level. This one gives everybody the same questions.",
};

const minutesText = (minutes: number) => `${minutes} minutes`;
const listOf = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

/** A practice test's own page: what to know before starting, then the start, resume or result link (and Speaking for IELTS). */
export function PracticeTestIntro({ test, waitingForParent }: { test: PracticeTestPage; waitingForParent: boolean }) {
  const { attempt, speaking, sections, hasSpeaking } = test;
  const ielts = test.exam === "IELTS";
  const listening = sections.some((section) => section.key === "listening");
  const essays = sections.filter((section) => section.key === "writing" || section.key === "analytical_writing" || section.key === "essay");
  const total = sections.reduce((sum, section) => sum + section.minutes, 0);
  const name = ielts ? listOf(sections.map((section) => section.title)) : "the test";
  const start = `Start ${name}`;
  return (
    <div className="mt-3 flex flex-col gap-8">
      {test.label ? <p><StatusPill tone="warning" className="whitespace-normal!">{test.label}</StatusPill></p> : null}
      <section aria-labelledby="before" className="rounded-card border border-line bg-surface p-5">
        <h2 id="before" className="text-xl font-bold tracking-tight">Before you start</h2>
        <dl className="mt-3 divide-y divide-line rounded-lg bg-canvas px-4">
          {sections.map((section) => (
            <div key={section.key} className="flex flex-wrap justify-between gap-x-4 py-2">
              <dt className="font-bold">{section.title}</dt>
              <dd>{essays.includes(section) ? (section.questions > 1 ? `${section.questions} tasks` : "1 essay") : `${section.questions} questions`}, {minutesText(section.minutes)}</dd>
            </div>
          ))}
          {hasSpeaking ? <div className="flex flex-wrap justify-between gap-x-4 py-2"><dt className="font-bold">Speaking</dt><dd>3 parts, 11 to 14 minutes</dd></div> : null}
        </dl>
        <ul className="mt-4 flex list-disc flex-col gap-2 pl-5">
          <li><strong>One attempt only.</strong></li>
          {sections.length > 1 ? <li>Each section starts straight after the one before it. There&apos;s no break, and you can&apos;t go back to a finished section.</li> : null}
          <li>You can move between the questions in a section and change your answers until its time ends.</li>
          {listening ? <li>You hear each Listening recording once. You can&apos;t pause it, so find a quiet place and use headphones if you can.</li> : null}
          {hasSpeaking ? <li>You start Speaking separately, from this page.</li> : null}
          <li>If you close the page or lose your internet, your answers are kept and the clock keeps running. Answers typed offline count only if you reconnect before the time ends.</li>
          {essays.length > 0 ? <li>{ielts ? "Writing and Speaking are marked by AI, so their bands are estimates." : "Your essay is marked by AI, so its score is an estimate (beta)."}</li> : null}
          {ADAPTIVE[test.exam] ? <li>{ADAPTIVE[test.exam]}</li> : null}
          <li>{ielts && !listening ? "There's no Listening in this test. " : ""}This is a practice test. It gives marks, not an official score.</li>
        </ul>
      </section>
      <div className={hasSpeaking ? "grid gap-4 md:grid-cols-2" : "max-w-xl"}>
        <section aria-labelledby="main-test" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
          <h2 id="main-test" className="text-lg font-bold">{ielts ? name : test.title}</h2>
          <p className="text-ink-muted">{minutesText(total)} in one go. A computer works best.</p>
          <div className="mt-auto">
            {!attempt ? (
              listening ? <SoundCheckStart formId={test.id} label={start} /> : <StartTestButton formId={test.id} label={start} />
            ) : (
              <Link href={`/mock-tests/attempts/${attempt.attemptId}`} className={buttonClassName()}>{attempt.status === "in_progress" ? "Resume: the clock is running" : "See your results"}</Link>
            )}
          </div>
        </section>
        {hasSpeaking ? (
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
        ) : null}
      </div>
    </div>
  );
}
