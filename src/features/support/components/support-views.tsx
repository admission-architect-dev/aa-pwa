import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { GeneralAnswerLabel } from "@/features/knowledge-base/components/assistant-message";
import type { SessionUser } from "@/lib/auth/session";
import { getServerDeps } from "@/lib/server-deps";

import { getConversation, getTicket, listConversations, listOwnTickets, listTicketsForStaff, sharedConversationsOf, SUPPORT_TOPICS } from "../server/support";
import type { TicketStatus } from "../server/support.model";
import { ConversationControls, DeleteAllButton, NewTicketForm, TicketReplyForm } from "./support-forms";

const deps = () => getServerDeps();
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });
const CARD = "rounded-card border border-line bg-surface p-4";

export async function ChatHistory({ user }: { user: SessionUser }) {
  const conversations = await listConversations(user, deps().env);
  if (conversations.length === 0) return <EmptyState title="No saved chats" description="Chats from the assistant appear here." />;
  return (
    <div className="mt-6 flex flex-col gap-4">
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {conversations.map((conversation) => (
          <li key={conversation.id} className="flex flex-wrap justify-between gap-2 px-4 py-3">
            <Link href={`/ai-assistant/history/${conversation.id}`} className="font-semibold underline">
              {conversation.title}
            </Link>
            <span className="text-sm text-ink-muted">
              {conversation.turns} question{conversation.turns === 1 ? "" : "s"} · {when(conversation.updatedAt)}
              {conversation.shared ? " · shared with mentors" : ""}
            </span>
          </li>
        ))}
      </ul>
      <DeleteAllButton />
    </div>
  );
}

function Transcript({ turns }: { turns: { question: string; answer: string; status: string; at: string }[] }) {
  return (
    <ol className="flex flex-col gap-4">
      {turns.map((turn) => (
        <li key={turn.at} className="flex flex-col gap-2">
          <p className="max-w-[85%] self-end whitespace-pre-wrap rounded-card bg-brand-soft px-4 py-2">{turn.question}</p>
          {turn.status === "general" ? (
            <div>
              <GeneralAnswerLabel />
            </div>
          ) : null}
          <p className="whitespace-pre-wrap">{turn.answer}</p>
        </li>
      ))}
    </ol>
  );
}

export async function ConversationPage({ user, conversationId }: { user: SessionUser; conversationId: string }) {
  const conversation = await getConversation(user, conversationId, deps().env);
  if (!conversation) notFound();
  const own = conversation.ownerId === user.id;
  return (
    <div className="mt-6 flex flex-col gap-6">
      <Transcript turns={conversation.turns} />
      {own ? (
        <>
          <p>
            <Link href={`/ai-assistant/tickets/new?conversation=${conversation.id}`} className="font-semibold text-brand-strong underline">
              Ask a counsellor about this chat
            </Link>
          </p>
          <ConversationControls conversationId={conversation.id} shared={conversation.shared} />
        </>
      ) : null}
    </div>
  );
}

export async function SharedChats({ user, studentId }: { user: SessionUser; studentId: string }) {
  const conversations = await sharedConversationsOf(user, studentId, deps().env);
  if (conversations.length === 0) return <EmptyState title="Nothing shared" description="The student hasn't shared any assistant chats with you." />;
  return (
    <ul className="mt-6 divide-y divide-line rounded-card border border-line bg-surface">
      {conversations.map((conversation) => (
        <li key={conversation.id} className="px-4 py-3">
          <Link href={`/mentor/chats/${conversation.id}`} className="font-semibold underline">
            {conversation.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export async function OwnTickets({ user }: { user: SessionUser }) {
  const tickets = await listOwnTickets(user.id, deps().clock.now());
  return (
    <div className="mt-6 flex flex-col gap-4">
      <p>
        <Link href="/ai-assistant/tickets/new" className="font-semibold text-brand-strong underline">
          Ask a counsellor a new question
        </Link>
      </p>
      {tickets.length === 0 ? <EmptyState title="No questions yet" description="Questions you send to a counsellor appear here." /> : null}
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {tickets.map((ticket) => (
          <li key={ticket.id} className="flex flex-wrap justify-between gap-2 px-4 py-3">
            <Link href={`/ai-assistant/tickets/${ticket.id}`} className="font-semibold underline">
              {ticket.topic}
            </Link>
            <span className="text-sm text-ink-muted">
              {ticket.status === "answered" ? "Reply waiting" : ticket.status} · {when(ticket.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NewTicket({ conversationId }: { conversationId: string | null }) {
  return (
    <div className="mt-6">
      <NewTicketForm conversationId={conversationId} topics={SUPPORT_TOPICS} />
    </div>
  );
}

export async function TicketPage({ user, ticketId, staffView }: { user: SessionUser; ticketId: string; staffView: boolean }) {
  const ticket = await getTicket(user, ticketId, deps().env, deps().clock.now());
  if (!ticket) notFound();
  return (
    <div className="mt-6 flex flex-col gap-6">
      <div className={CARD}>
        <p className="font-semibold">
          {ticket.topic} <span className="font-normal text-ink-muted">· {ticket.status} · {ticket.priority} priority</span>
        </p>
        <p className="text-sm text-ink-muted">
          Opened {when(ticket.createdAt)}
          {staffView ? ` · reply due ${when(ticket.slaDueAt)}${ticket.overdue ? " (overdue)" : ""}` : ""}
        </p>
      </div>
      {ticket.transcript ? (
        <details className={CARD}>
          <summary className="cursor-pointer font-semibold">Assistant chat that was attached</summary>
          <p className="mt-3 whitespace-pre-wrap text-sm">{ticket.transcript}</p>
        </details>
      ) : null}
      <ol className="flex flex-col gap-3">
        {ticket.messages.map((message) => (
          <li key={message.at} className={`rounded-card p-4 ${message.staff ? "border border-line bg-surface" : "bg-brand-soft"}`}>
            <p className="text-sm text-ink-muted">
              {message.staff ? "Admission Architect" : staffView ? "Student" : "You"} · {when(message.at)}
            </p>
            <p className="mt-1 whitespace-pre-wrap">{message.text}</p>
          </li>
        ))}
      </ol>
      {ticket.status !== "closed" ? <TicketReplyForm ticketId={ticket.id} canClose /> : <p className="text-ink-muted">This question is closed.</p>}
    </div>
  );
}

export async function StaffTickets({ status }: { status: TicketStatus | "all" }) {
  const tickets = await listTicketsForStaff(status, deps().clock.now());
  return (
    <div className="mt-6 flex flex-col gap-4">
      <nav aria-label="Filter" className="flex gap-4 text-sm">
        {(["open", "answered", "closed", "all"] as const).map((value) => (
          <Link key={value} href={`/admin/support?status=${value}`} className={value === status ? "font-semibold underline" : "underline"}>
            {value}
          </Link>
        ))}
      </nav>
      {tickets.length === 0 ? <EmptyState title="Nothing here" description="No questions with this status." /> : null}
      <ul className="divide-y divide-line rounded-card border border-line bg-surface">
        {tickets.map((ticket) => (
          <li key={ticket.id} className="flex flex-wrap justify-between gap-2 px-4 py-3">
            <Link href={`/admin/support/${ticket.id}`} className="font-semibold underline">
              {ticket.studentName}: {ticket.topic}
            </Link>
            <span className={`text-sm ${ticket.overdue ? "font-semibold text-danger" : "text-ink-muted"}`}>
              {ticket.priority} · {ticket.status} · due {when(ticket.slaDueAt)}
              {ticket.overdue ? " · overdue" : ""}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
