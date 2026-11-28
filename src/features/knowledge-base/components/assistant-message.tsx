import Link from "next/link";

import type { AssistantReply } from "../server/assistant-answer";

const COUNSELLOR_HREF = "/contact?utm_source=assistant";

/** KB-03 mixed mode: a general answer is always labelled as not from our guides. */
export function GeneralAnswerLabel() {
  return <p className="mb-2 inline-block rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-ink">General answer, not from our guides</p>;
}

export function GeneralAnswerNote() {
  return (
    <p className="mt-3 text-sm text-ink-muted">
      Fees, visa rules and deadlines change. Check them on the official university or government website, or{" "}
      <Link href={COUNSELLOR_HREF} className="font-semibold text-brand-strong underline">
        talk to a counsellor
      </Link>
      .
    </p>
  );
}

/** Plain text on purpose: model output is never rendered as HTML or Markdown. */
export function AssistantBubble({ reply }: { reply: AssistantReply }) {
  if (reply.status === "general") {
    return (
      <div className="max-w-prose">
        <GeneralAnswerLabel />
        <p className="leading-7 whitespace-pre-wrap">{reply.answer}</p>
        <GeneralAnswerNote />
      </div>
    );
  }
  return (
    <div className="max-w-prose">
      <p className="leading-7 whitespace-pre-wrap">{reply.answer}</p>
      {reply.citations.length > 0 ? (
        <div className="mt-3 text-sm">
          <p className="font-semibold">From our guides</p>
          <ul className="mt-1 space-y-1">
            {reply.citations.map((citation) => (
              <li key={citation.href}>
                <Link href={citation.href} className="font-medium text-brand-strong underline">
                  {citation.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {reply.status !== "answered" ? (
        <Link href={COUNSELLOR_HREF} className="mt-3 inline-block font-semibold text-brand-strong underline">
          Talk to a counsellor
        </Link>
      ) : null}
    </div>
  );
}

export function AssistantLimitNotice({ message, signedIn }: { message: string; signedIn: boolean }) {
  return (
    <div role="status" className="rounded-lg bg-brand-soft px-4 py-3 text-sm">
      <p>{message}</p>
      <p className="mt-2 flex flex-wrap gap-4 font-semibold">
        {signedIn ? null : (
          <Link href="/register" className="text-brand-strong underline">
            Create a free account
          </Link>
        )}
        <Link href={COUNSELLOR_HREF} className="text-brand-strong underline">
          Talk to a counsellor
        </Link>
      </p>
    </div>
  );
}
