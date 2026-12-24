"use client";

import Link from "next/link";
import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";
import { TurnstileWidget } from "@/features/auth/components/turnstile-widget";

import { MAX_EARLIER_QUESTION_CHARS, MAX_EARLIER_QUESTIONS, MAX_MESSAGE_CHARS } from "../constants/assistant.constants";
import { askAssistant } from "../server/actions";
import type { AssistantReply } from "../server/assistant-answer";
import { AssistantBubble, AssistantLimitNotice } from "./assistant-message";

type Turn = { id: number; question: string; reply: AssistantReply };

const subscribeNever = () => () => undefined;
const COUNTER_FROM = MAX_MESSAGE_CHARS - 200;

/**
 * Public page: the conversation lives only in this component and nothing is
 * saved (decision 6). Signed-in assistant page (`saveHistory`): each turn is
 * saved to the student's history (KB-06) and they can hand it to a counsellor (KB-07).
 */
const SECURITY_CHECK_PROMPT = "Complete the security check, then press Send.";

/** `initialQuestion` fills the box (e.g. from the dashboard); it is never sent until the student presses Send. */
export function AssistantChat({
  signedIn,
  topic,
  initialQuestion,
  saveHistory = false,
  retentionMonths = 12,
}: {
  signedIn: boolean;
  topic?: string | null;
  initialQuestion?: string | null;
  saveHistory?: boolean;
  retentionMonths?: number;
}) {
  const interactive = useSyncExternalStore(subscribeNever, () => true, () => false);
  const [draft, setDraft] = useState(initialQuestion?.trim().slice(0, MAX_MESSAGE_CHARS) || (topic ? `Tell me about ${topic}` : ""));
  const [turns, setTurns] = useState<Turn[]>([]);
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState<string | null>(null);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [checkRound, setCheckRound] = useState(0);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  // Once the check passes, its "complete the security check" prompt is no longer true (QA pass 2).
  const onToken = useCallback((value: string | null) => {
    setToken(value);
    if (value) setError((current) => (current === SECURITY_CHECK_PROMPT ? null : current));
  }, []);

  useEffect(() => {
    if (turns.length > 0 || asking) end.current?.scrollIntoView({ block: "nearest" });
  }, [turns, asking]);

  function send() {
    const question = draft.trim();
    if (!question || pending || limit) return;
    if (needsCheck && !token) return;
    const earlierQuestions = turns.slice(-MAX_EARLIER_QUESTIONS).map((turn) => turn.question.slice(0, MAX_EARLIER_QUESTION_CHARS).trim());
    setError(null);
    setAsking(question);
    setDraft("");
    startTransition(async () => {
      try {
        const result = await askAssistant({ message: question, earlierQuestions, ...(token ? { turnstileToken: token } : {}), ...(saveHistory ? { save: true, ...(conversationId ? { conversationId } : {}) } : {}) });
        if (result.ok) {
          const reply: AssistantReply = { status: result.data.status, answer: result.data.answer, citations: result.data.citations };
          setTurns((current) => [...current, { id: current.length, question, reply }]);
          if (result.data.conversationId) setConversationId(result.data.conversationId);
          setNeedsCheck(false);
          setToken(null);
          return;
        }
        setDraft(question);
        if (result.error.code === "DAILY_LIMIT_REACHED") {
          setLimit(result.error.message);
        } else if (result.error.details.some((detail) => detail.field === "turnstileToken")) {
          setNeedsCheck(true);
          setToken(null);
          setCheckRound((round) => round + 1);
          setError(SECURITY_CHECK_PROMPT);
        } else {
          setError(result.error.message);
        }
      } catch {
        setDraft(question);
        setError("We couldn't reach Archie. Check your connection and try again.");
      } finally {
        setAsking(null);
      }
    });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    send();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div role="log" aria-live="polite" aria-label="Conversation" className="flex flex-col gap-6 rounded-[22px] border border-line bg-canvas p-4 sm:p-6">
        {turns.length === 0 && !asking ? (
          <div className="text-ink-muted">
            <p>Ask about studying abroad. I&apos;ll answer from Admission Architect&apos;s published guides, or give a clearly labelled general answer when no guide covers it.</p>
            <p className="mt-3 flex flex-wrap gap-2 text-sm font-bold">
              <Link href="/cost-calculator" className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-brand no-underline hover:border-brand">
                Estimate living costs
              </Link>
              <Link href="/ielts-sample" className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-brand no-underline hover:border-brand">
                Try the free IELTS reading test
              </Link>
              <Link href="/contact?utm_source=assistant" className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-brand no-underline hover:border-brand">
                Talk to a counsellor
              </Link>
            </p>
          </div>
        ) : null}
        {turns.map((turn) => (
          <div key={turn.id} className="flex flex-col gap-3">
            <p className="max-w-[85%] self-end rounded-[18px] rounded-br-md bg-brand px-4 py-2.5 whitespace-pre-wrap text-white">{turn.question}</p>
            <AssistantBubble reply={turn.reply} />
          </div>
        ))}
        {asking ? (
          <div className="flex flex-col gap-3">
            <p className="max-w-[85%] self-end rounded-[18px] rounded-br-md bg-brand px-4 py-2.5 whitespace-pre-wrap text-white">{asking}</p>
            <p className="text-ink-muted">Thinking…</p>
          </div>
        ) : null}
        <div ref={end} />
      </div>

      {saveHistory && conversationId ? (
        <p className="text-sm">
          Need a person?{" "}
          <Link href={`/ai-assistant/tickets/new?conversation=${conversationId}`} className="inline-flex min-h-11 items-center font-bold text-link underline">
            Ask a counsellor about this chat
          </Link>
        </p>
      ) : null}
      {limit ? <AssistantLimitNotice message={limit} signedIn={signedIn} /> : null}
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}

      {limit ? null : (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <label htmlFor="assistant-question" className="font-semibold">
            Your question
          </label>
          <textarea
            id="assistant-question"
            rows={3}
            maxLength={MAX_MESSAGE_CHARS}
            value={draft}
            disabled={!interactive}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            className="w-full rounded-control border border-field-line bg-surface px-3 py-2.5 text-base hover:border-brand focus-visible:ring-2 focus-visible:ring-link"
          />
          {draft.length >= COUNTER_FROM ? (
            <p className="text-sm text-ink-muted">
              {draft.length} of {MAX_MESSAGE_CHARS} characters
            </p>
          ) : null}
          {needsCheck ? <TurnstileWidget key={checkRound} onToken={onToken} /> : null}
          <div>
            <Button type="submit" size="lg" disabled={!interactive || pending || !draft.trim() || (needsCheck && !token)}>
              {pending ? "Sending…" : "Send"}
            </Button>
          </div>
        </form>
      )}
      <p className="text-sm text-ink-muted">Answers come from our published guides where we have one, and otherwise are general answers. Both can be wrong, so check important details on the official university or government website or with a counsellor. Your question is sent to our AI provider, so please don&apos;t include personal details.{" "}
        {saveHistory ? (
          <>
            Your chats are saved, encrypted, to your{" "}
            <Link href="/ai-assistant/history" className="font-semibold text-link underline">
              history
            </Link>{" "}
            and deleted after {retentionMonths} months. You can delete them sooner, and nobody else sees them unless you share one.
          </>
        ) : (
          "We don't save chats, and leaving this page clears them."
        )}
      </p>
    </div>
  );
}
