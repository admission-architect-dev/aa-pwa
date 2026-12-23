"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";

import { closeSupportTicket, deleteAllConversations, deleteConversation, openSupportTicket, replySupportTicket, shareConversation } from "../server/actions";

export function ConversationControls({ conversationId, shared }: { conversationId: string; shared: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="secondary" disabled={pending} onClick={() => startTransition(async () => { if ((await shareConversation({ conversationId, shared: !shared })).ok) router.refresh(); })}>
        {shared ? "Stop sharing with my mentors" : "Share with my mentors"}
      </Button>
      <Button type="button" variant="ghost" disabled={pending} onClick={() => startTransition(async () => { if ((await deleteConversation({ conversationId })).ok) router.push("/ai-assistant/history"); })}>
        Delete this chat
      </Button>
    </div>
  );
}

export function DeleteAllButton() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  if (!confirming)
    return (
      <Button type="button" variant="ghost" onClick={() => setConfirming(true)}>
        Delete all my chats
      </Button>
    );
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      Delete every saved chat? This can&apos;t be undone.
      <Button type="button" variant="secondary" disabled={pending} onClick={() => startTransition(async () => { if ((await deleteAllConversations({})).ok) router.refresh(); setConfirming(false); })}>
        Yes, delete all
      </Button>
      <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
        Keep them
      </Button>
    </span>
  );
}

export function NewTicketForm({ conversationId, topics }: { conversationId: string | null; topics: Record<string, string> }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await openSupportTicket({ conversationId, topic: String(form.get("topic")) as "other", priority: form.get("urgent") === "on" ? "high" : "normal", message: String(form.get("message") ?? "").trim() });
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setAlert(result.error.details[0]?.message ?? result.error.message);
        return;
      }
      router.push(`/ai-assistant/tickets/${result.data.ticketId}`);
    });
  }
  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      {alert ? <FormAlert tone="error">{alert}</FormAlert> : null}
      {conversationId ? <p className="text-sm">Your assistant chat will be attached so the counsellor can see what you asked.</p> : null}
      <label className={LABEL_CLASS}>
        Topic
        <select name="topic" defaultValue="admissions" className={inputClassName()}>
          {Object.entries(topics).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Your question {conversationId ? <span className="font-normal text-ink-muted">(optional)</span> : null}
        <textarea name="message" rows={4} maxLength={3000} className={`${inputClassName(Boolean(errors.message))} py-2`} />
        {errors.message ? <span className={ERROR_CLASS}>{errors.message}</span> : null}
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" name="urgent" />
        It&apos;s urgent (for example a deadline in the next few days)
      </label>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send to a counsellor"}
        </Button>
      </div>
    </form>
  );
}

export function TicketReplyForm({ ticketId, canClose }: { ticketId: string; canClose: boolean }) {
  const router = useRouter();
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const text = String(new FormData(element).get("text") ?? "").trim();
    startTransition(async () => {
      const result = await replySupportTicket({ ticketId, text });
      if (!result.ok) return setAlert(result.error.message);
      element.reset();
      router.refresh();
    });
  }
  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-3">
      {alert ? <FormAlert tone="error">{alert}</FormAlert> : null}
      <label className={LABEL_CLASS}>
        Reply
        <textarea name="text" rows={4} maxLength={5000} className={`${inputClassName()} py-2`} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          Send
        </Button>
        {canClose ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => startTransition(async () => { if ((await closeSupportTicket({ ticketId })).ok) router.refresh(); })}>
            Close question
          </Button>
        ) : null}
      </div>
    </form>
  );
}
