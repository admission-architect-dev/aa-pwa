import Link from "next/link";

import type { AssistantReply } from "../server/assistant-answer";

const COUNSELLOR_HREF = "/contact?utm_source=assistant";

const CHIP = "inline-block rounded-full px-3 py-1 text-xs font-bold";

/** KB-03 mixed mode: a general answer is always labelled as not from our guides. */
export function GeneralAnswerLabel() {
  return <p className={`${CHIP} mb-2 bg-accent-soft text-ink`}>General answer, not from our guides</p>;
}

/** "From our guide: {title}" chip for an answer drawn from our published guides. */
export function GuideAnswerLabel({ titles }: { titles: readonly string[] }) {
  if (titles.length === 0) return null;
  return (
    <p className={`${CHIP} mb-2 bg-success-soft text-success`}>
      {titles.length === 1 ? "From our guide" : "From our guides"}: {titles.join(" · ")}
    </p>
  );
}

export function GeneralAnswerNote() {
  return (
    <p className="mt-3 text-sm text-ink-muted">
      Fees, visa rules and deadlines change. Check them on the official university or government website, or{" "}
      <Link href={COUNSELLOR_HREF} className="font-semibold text-link underline">
        talk to a counsellor
      </Link>
      .
    </p>
  );
}

/** The assistant's side of the chat: emblem, then the reply in a card. */
function AssistantFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex max-w-[92%] items-start gap-3 self-start">
      {/* Drawn as a background, so an answer bubble never contains an <img> (see the text-only test). */}
      <span
        aria-hidden="true"
        className="mt-1 inline-flex size-9 shrink-0 rounded-full border border-line bg-surface bg-[length:1.5rem] bg-center bg-no-repeat"
        style={{ backgroundImage: "url(/images/brand/logo-emblem.png)" }}
      />
      <div className="min-w-0 rounded-[18px] rounded-tl-md border border-line bg-surface px-4 py-3">{children}</div>
    </div>
  );
}

/** Plain text on purpose: model output is never rendered as HTML or Markdown. */
export function AssistantBubble({ reply }: { reply: AssistantReply }) {
  if (reply.status === "general") {
    return (
      <AssistantFrame>
        <GeneralAnswerLabel />
        <p className="leading-7 whitespace-pre-wrap">{reply.answer}</p>
        <GeneralAnswerNote />
      </AssistantFrame>
    );
  }
  return (
    <AssistantFrame>
      <GuideAnswerLabel titles={reply.citations.map((citation) => citation.title)} />
      <p className="leading-7 whitespace-pre-wrap">{reply.answer}</p>
      {reply.citations.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-x-4">
          {reply.citations.map((citation) => (
            <li key={citation.href}>
              <Link href={citation.href} className="inline-flex min-h-11 items-center text-sm font-bold text-link underline-offset-2 hover:underline">
                Read the full guide<span className="sr-only">: {citation.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {reply.status !== "answered" ? (
        <Link href={COUNSELLOR_HREF} className="mt-1 inline-flex min-h-11 items-center font-bold text-link underline">
          Talk to a counsellor
        </Link>
      ) : null}
    </AssistantFrame>
  );
}

export function AssistantLimitNotice({ message, signedIn }: { message: string; signedIn: boolean }) {
  return (
    <div role="status" className="rounded-[18px] bg-brand-soft px-4 py-3 text-sm">
      <p>{message}</p>
      <p className="mt-2 flex flex-wrap gap-4 font-semibold">
        {signedIn ? null : (
          <Link href="/register" className="inline-flex min-h-11 items-center text-link underline">
            Create a free account
          </Link>
        )}
        <Link href={COUNSELLOR_HREF} className="inline-flex min-h-11 items-center text-link underline">
          Talk to a counsellor
        </Link>
      </p>
    </div>
  );
}
