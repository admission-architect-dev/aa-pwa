import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { BETA_LABEL } from "@/features/mock-engine/constants/engine.constants";
import { AutoRefresh, DeleteRecordingsButton, SpeakingRecorder } from "@/features/speaking-ai/components/speaking-controls";
import { PART2_TITLE } from "@/features/speaking-ai/components/speaking-options";
import { getOwnSpeaking } from "@/features/speaking-ai/server/speaking";
import { requireUser } from "@/lib/auth/require";

export const metadata: Metadata = { title: "Speaking test", robots: { index: false } };

async function Attempt({ params }: { params: Promise<{ attemptId: string }> }) {
  const user = await requireUser();
  const { attemptId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(attemptId)) notFound();
  const view = await getOwnSpeaking(user, attemptId);
  if (!view) notFound();
  const title = view.test ? `Speaking: ${view.test.title.split(":")[0]}` : view.mode === "full" ? "Full Speaking test" : PART2_TITLE;
  const beta = view.test ? <p className="mt-2 font-semibold text-warning">{BETA_LABEL}. Speaking is marked by AI.</p> : null;
  if (view.status === "recording") {
    return (
      <>
        <PageHeader title={title} description="Your answers are saved as you record them." />
        {beta}
        <SpeakingRecorder attemptId={view.id} items={view.items} />
      </>
    );
  }
  const processing = ["queued", "transcribing", "scoring"].includes(view.status);
  return (
    <>
      <PageHeader title={title} description="Estimated results, not an official IELTS score." />
      {beta}
      {processing ? (
        <>
          <AutoRefresh seconds={5} />
          <p role="status" className="mt-6 rounded-lg bg-brand-soft px-4 py-3">We&apos;re listening to your answers and scoring them. This usually takes a minute.</p>
        </>
      ) : null}
      {view.status === "failed" ? <p className="mt-6 text-danger">Something went wrong while scoring. {view.test ? <>This doesn&apos;t count as your attempt, so please try again from the test&apos;s page.</> : <>This test doesn&apos;t count towards today&apos;s limit, so please try again.</>}</p> : null}
      {view.result?.noScoreReason ? (
        <p className="mt-6 rounded-lg bg-canvas px-4 py-3">
          {view.result.noScoreReason === "not_english" ? "We couldn't hear enough English to give a band." : "There wasn't enough speech to give a band. Try to speak for most of the time allowed."}
        </p>
      ) : null}
      {view.result?.overall !== null && view.result?.overall !== undefined ? (
        <section aria-labelledby="bands" className="mt-6">
          <p id="bands" className="text-2xl font-bold">{view.test ? "AI estimate (beta): band" : "Estimated band"} {view.result.overall}</p>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {view.result.criteria.map((criterion) => (
              <div key={criterion.name} className="rounded-card border border-line bg-surface p-4">
                <dt className="font-semibold">
                  {criterion.name}: {criterion.band}
                  {criterion.name === "Pronunciation" && view.result?.pronunciationIndicative ? <span className="text-sm font-normal text-ink-muted"> (indicative)</span> : null}
                </dt>
                <dd className="mt-1 text-ink-muted">{criterion.feedback}</dd>
              </div>
            ))}
          </dl>
          {view.result.examples.length > 0 ? (
            <div className="mt-6">
              <h2 className="text-lg font-semibold">From your answers</h2>
              <ul className="mt-2 flex flex-col gap-2">
                {view.result.examples.map((example, index) => (
                  <li key={index}>
                    <span className="text-ink-muted">You said:</span> “{example.original}”<br />
                    <span className="text-ink-muted">Try:</span> “{example.improved}”
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
      <section aria-labelledby="transcript" className="mt-10">
        <h2 id="transcript" className="text-xl font-bold tracking-tight">Your answers</h2>
        <ol className="mt-4 flex flex-col gap-3">
          {view.items.map((item) => (
            <li key={item.key} className="rounded-card border border-line bg-surface p-4">
              <p className="font-medium">Part {item.part}: {item.prompt}</p>
              {item.transcript ? <p className="mt-2 text-ink-muted">{item.transcript}</p> : null}
              {item.hasAudio ? <audio controls preload="none" src={`/api/v1/speaking/audio?attemptId=${view.id}&item=${item.key}`} className="mt-2 w-full" /> : null}
            </li>
          ))}
        </ol>
        {!processing && view.items.some((item) => item.hasAudio) ? <div className="mt-4"><DeleteRecordingsButton attemptId={view.id} /></div> : null}
      </section>
      <p className="mt-8">{view.test ? <Link href={`/mock-tests/${view.test.formId}`}>Back to the practice test</Link> : <Link href="/speaking">Back to speaking practice</Link>}</p>
    </>
  );
}

export default function SpeakingAttemptPage(props: PageProps<"/speaking/[attemptId]">) {
  return (
    <Suspense fallback={<p className="mt-6 text-ink-muted">Loading…</p>}>
      <Attempt params={props.params} />
    </Suspense>
  );
}
