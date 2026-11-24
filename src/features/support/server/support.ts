import "server-only";

import { z } from "zod";

import { isAssignedMentor } from "@/features/document-vault/server/documents";
import type { AssistantReply } from "@/features/knowledge-base/server/assistant-answer";
import { notify, sendQueuedEmails } from "@/features/notifications/server/notify";
import { getSetting, getSettings } from "@/features/settings/server/settings";
import type { GuardDefinition } from "@/lib/access/guard";
import { actorOf, recordAudit } from "@/lib/audit/record-audit";
import { appSecretFor } from "@/lib/auth/auth";
import { openSecret, sealSecret } from "@/lib/auth/secret-box";
import type { SessionUser } from "@/lib/auth/session";
import { UserModel } from "@/lib/auth/user.model";
import { op } from "@/lib/db/connect";
import { AppError } from "@/lib/errors/app-error";
import type { Role } from "@/lib/permissions/roles";
import type { ServerDeps } from "@/lib/server-deps";
import { DAY_MS, HOUR_MS } from "@/lib/time/clock";

import { ConversationModel, type ConversationRecord, SupportTicketModel, type SupportTicketRecord, TICKET_PRIORITIES, type TicketStatus } from "./support.model";

type Env = ServerDeps["env"];
type Deps = Pick<ServerDeps, "env" | "clock" | "email">;

export const SUPPORT_TOPICS = {
  admissions: "Admissions and applications",
  visa: "Visa",
  tests: "English and admissions tests",
  costs: "Costs and scholarships",
  payments: "Payments and refunds",
  account: "My account",
  other: "Something else",
} as const;
export type SupportTopic = keyof typeof SUPPORT_TOPICS;
const TOPIC_KEYS = Object.keys(SUPPORT_TOPICS) as [SupportTopic, ...SupportTopic[]];

export const MAX_TURNS = 100;
export const MAX_OPEN_TICKETS = 5;
const STAFF_ROLES: Role[] = ["admin", "super_admin"];

function seal(text: string, env: Env): string {
  return sealSecret(Buffer.from(text, "utf8"), appSecretFor(env));
}

function unseal(sealed: string, env: Env): string {
  try {
    return openSecret(sealed, appSecretFor(env)).toString("utf8");
  } catch {
    return "[This text can't be read: the app secret has changed]";
  }
}

function signedIn(user: SessionUser | null): SessionUser {
  if (!user) throw new AppError("UNAUTHENTICATED", "You need to sign in.");
  return user;
}

// ─── Saved conversations (KB-06) ───────────────────────────────────────────

/**
 * Saves one question and answer for a signed-in user and returns the
 * conversation id. A missing, foreign or full conversation starts a new one.
 * Guests' chats are never saved.
 */
export async function recordTurn(userId: string, conversationId: string | null | undefined, question: string, reply: AssistantReply, env: Env, now: Date): Promise<string> {
  const turn = { questionSealed: seal(question, env), answerSealed: seal(reply.answer, env), status: reply.status, citations: reply.citations.slice(0, 10), at: now };
  if (conversationId) {
    const updated = await ConversationModel.updateOne(
      { _id: conversationId, userId, [`turns.${MAX_TURNS - 1}`]: op({ $exists: false }) },
      { $push: { turns: turn }, $set: { updatedAt: now } },
    );
    if (updated.modifiedCount === 1) return conversationId;
  }
  const [created] = await ConversationModel.create([{ userId, titleSealed: seal(question.slice(0, 120), env), turns: [turn], sharedWithMentors: false, createdAt: now, updatedAt: now }]);
  if (!created) throw new Error("Conversation not saved");
  return created._id;
}

export type ConversationSummary = { id: string; title: string; turns: number; shared: boolean; updatedAt: string };
export type ConversationView = { id: string; ownerId: string; shared: boolean; turns: { question: string; answer: string; status: string; citations: { title: string; href: string }[]; at: string }[] };

export async function listConversations(user: SessionUser, env: Env): Promise<ConversationSummary[]> {
  const conversations = await ConversationModel.find({ userId: user.id }, { titleSealed: 1, sharedWithMentors: 1, updatedAt: 1, "turns.at": 1 }).sort({ updatedAt: -1 }).limit(100).lean<ConversationRecord[]>();
  return conversations.map((conversation) => ({ id: conversation._id, title: unseal(conversation.titleSealed, env), turns: conversation.turns.length, shared: conversation.sharedWithMentors, updatedAt: conversation.updatedAt.toISOString() }));
}

/** The owner, or an assigned mentor when the owner shared it (KB-06). Nobody else. */
export async function getConversation(user: SessionUser, conversationId: string, env: Env): Promise<ConversationView | null> {
  if (!z.uuid().safeParse(conversationId).success) return null;
  const conversation = await ConversationModel.findById(conversationId).lean<ConversationRecord>();
  if (!conversation) return null;
  const allowed = conversation.userId === user.id || (conversation.sharedWithMentors && user.role === "mentor" && (await isAssignedMentor(user.id, conversation.userId)));
  if (!allowed) return null;
  return {
    id: conversation._id,
    ownerId: conversation.userId,
    shared: conversation.sharedWithMentors,
    turns: conversation.turns.map((turn) => ({ question: unseal(turn.questionSealed, env), answer: unseal(turn.answerSealed, env), status: turn.status, citations: turn.citations, at: turn.at.toISOString() })),
  };
}

export async function sharedConversationsOf(user: SessionUser, studentId: string, env: Env): Promise<ConversationSummary[]> {
  if (user.role !== "mentor" || !(await isAssignedMentor(user.id, studentId))) return [];
  const conversations = await ConversationModel.find({ userId: studentId, sharedWithMentors: true }).sort({ updatedAt: -1 }).limit(50).lean<ConversationRecord[]>();
  return conversations.map((conversation) => ({ id: conversation._id, title: unseal(conversation.titleSealed, env), turns: conversation.turns.length, shared: true, updatedAt: conversation.updatedAt.toISOString() }));
}

const conversationIdInput = z.object({ conversationId: z.uuid() });

export const deleteConversationDefinition = {
  name: "support.conversation-delete",
  access: { kind: "authenticated" },
  input: conversationIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    await ConversationModel.deleteOne({ _id: input.conversationId, userId: user.id });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof conversationIdInput, { ok: true }>;

const noInput = z.object({});

export const deleteAllConversationsDefinition = {
  name: "support.conversation-delete-all",
  access: { kind: "authenticated" },
  input: noInput,
  handler: async (_input, ctx) => {
    const user = signedIn(ctx.user);
    const { deletedCount } = await ConversationModel.deleteMany({ userId: user.id });
    await recordAudit({ actor: actorOf(user), action: "assistant.history_deleted", targetType: "user", targetId: user.id, meta: ctx.meta, after: { conversations: deletedCount } });
    return { deleted: deletedCount };
  },
} satisfies GuardDefinition<typeof noInput, { deleted: number }>;

const shareInput = z.object({ conversationId: z.uuid(), shared: z.boolean() });

export const shareConversationDefinition = {
  name: "support.conversation-share",
  access: { kind: "authenticated" },
  input: shareInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const updated = await ConversationModel.updateOne({ _id: input.conversationId, userId: user.id }, { $set: { sharedWithMentors: input.shared } });
    if (updated.matchedCount === 0) throw new AppError("NOT_FOUND", "Conversation not found.");
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof shareInput, { ok: true }>;

// ─── Human handoff (KB-07) ─────────────────────────────────────────────────

export const openTicketInput = z.object({
  conversationId: z.uuid().nullable().default(null),
  topic: z.enum(TOPIC_KEYS),
  priority: z.enum(TICKET_PRIORITIES).default("normal"),
  message: z.string().trim().max(3000).default(""),
});

function transcriptOf(conversation: ConversationRecord, env: Env): string {
  return conversation.turns.map((turn) => `Student: ${unseal(turn.questionSealed, env)}\nAssistant: ${unseal(turn.answerSealed, env)}`).join("\n\n");
}

async function staffIds(): Promise<string[]> {
  return (await UserModel.find({ role: op({ $in: STAFF_ROLES }), status: "active" }, { _id: 1 }).lean()).map((user) => user._id);
}

export const openTicketDefinition = {
  name: "support.ticket-open",
  access: { kind: "authenticated" },
  input: openTicketInput,
  rateLimit: { limit: 10, windowMs: DAY_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    if (!input.conversationId && input.message.length < 10) throw new AppError("VALIDATION_FAILED", "Tell us what you need help with.", [{ field: "message", code: "too_small", message: "Write at least a sentence." }]);
    if ((await SupportTicketModel.countDocuments({ userId: user.id, status: op({ $in: ["open", "answered"] as TicketStatus[] }) })) >= MAX_OPEN_TICKETS) {
      throw new AppError("BUSINESS_RULE_VIOLATION", `You already have ${MAX_OPEN_TICKETS} open questions. We'll reply to those first.`);
    }
    const env = ctx.deps.env;
    let transcript = "";
    if (input.conversationId) {
      const conversation = await ConversationModel.findOne({ _id: input.conversationId, userId: user.id }).lean<ConversationRecord>();
      if (!conversation) throw new AppError("NOT_FOUND", "Conversation not found.");
      transcript = transcriptOf(conversation, env);
    }
    const now = ctx.deps.clock.now();
    const hours = await getSetting("support.slaHours");
    const [ticket] = await SupportTicketModel.create([
      {
        userId: user.id,
        conversationId: input.conversationId,
        topic: input.topic,
        priority: input.priority,
        status: "open",
        transcriptSealed: seal(transcript, env),
        messages: input.message ? [{ authorId: user.id, staff: false, textSealed: seal(input.message, env), at: now }] : [],
        assignedTo: null,
        slaDueAt: new Date(now.getTime() + (input.priority === "high" ? Math.ceil(hours / 2) : hours) * HOUR_MS),
        slaAlertedAt: null,
        firstResponseAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    if (!ticket) throw new Error("Ticket not created");
    const deps = ctx.deps;
    ctx.defer(async () => {
      const ids = [...(await notify(user.id, "support.ticket_created", { ticketId: ticket._id, hours: String(hours) }, deps)).deliveryIds];
      for (const staff of await staffIds()) ids.push(...(await notify(staff, "account.notice", { title: "New support question", message: `A student asked for help: ${SUPPORT_TOPICS[input.topic]}.` }, deps)).deliveryIds);
      await sendQueuedEmails(ids, deps);
    });
    return { ticketId: ticket._id };
  },
} satisfies GuardDefinition<typeof openTicketInput, { ticketId: string }>;

const replyInput = z.object({ ticketId: z.uuid(), text: z.string().trim().min(1).max(5000) });

export const replyTicketDefinition = {
  name: "support.ticket-reply",
  access: { kind: "authenticated" },
  input: replyInput,
  rateLimit: { limit: 120, windowMs: HOUR_MS },
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const ticket = await SupportTicketModel.findById(input.ticketId).lean<SupportTicketRecord>();
    const staff = user.permissions.has("support:manage");
    if (!ticket || (!staff && ticket.userId !== user.id)) throw new AppError("NOT_FOUND", "Ticket not found.");
    if (ticket.status === "closed") throw new AppError("INVALID_STATE", "This question is closed. Open a new one if you still need help.");
    const now = ctx.deps.clock.now();
    await SupportTicketModel.updateOne(
      { _id: ticket._id },
      {
        $push: { messages: { authorId: user.id, staff, textSealed: seal(input.text, ctx.deps.env), at: now } },
        $set: { status: staff ? "answered" : "open", updatedAt: now, ...(staff && !ticket.firstResponseAt ? { firstResponseAt: now, assignedTo: user.id } : {}) },
      },
    );
    if (staff) {
      await recordAudit({ actor: actorOf(user), action: "support.replied", targetType: "supportTicket", targetId: ticket._id, meta: ctx.meta });
      const deps = ctx.deps;
      ctx.defer(async () => {
        const result = await notify(ticket.userId, "support.replied", { ticketId: ticket._id }, deps);
        await sendQueuedEmails(result.deliveryIds, deps);
      });
    }
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof replyInput, { ok: true }>;

const ticketIdInput = z.object({ ticketId: z.uuid() });

export const closeTicketDefinition = {
  name: "support.ticket-close",
  access: { kind: "authenticated" },
  input: ticketIdInput,
  handler: async (input, ctx) => {
    const user = signedIn(ctx.user);
    const ticket = await SupportTicketModel.findById(input.ticketId).lean<SupportTicketRecord>();
    if (!ticket || (!user.permissions.has("support:manage") && ticket.userId !== user.id)) throw new AppError("NOT_FOUND", "Ticket not found.");
    await SupportTicketModel.updateOne({ _id: ticket._id }, { $set: { status: "closed", updatedAt: ctx.deps.clock.now() } });
    return { ok: true as const };
  },
} satisfies GuardDefinition<typeof ticketIdInput, { ok: true }>;

export type TicketSummary = { id: string; topic: string; priority: string; status: TicketStatus; createdAt: string; slaDueAt: string; overdue: boolean; studentName?: string };
export type TicketView = TicketSummary & { userId: string; transcript: string; messages: { staff: boolean; text: string; at: string; mine: boolean }[] };

function summary(ticket: SupportTicketRecord, now: Date): TicketSummary {
  return {
    id: ticket._id,
    topic: SUPPORT_TOPICS[ticket.topic as SupportTopic] ?? ticket.topic,
    priority: ticket.priority,
    status: ticket.status,
    createdAt: ticket.createdAt.toISOString(),
    slaDueAt: ticket.slaDueAt.toISOString(),
    overdue: !ticket.firstResponseAt && ticket.status === "open" && ticket.slaDueAt.getTime() < now.getTime(),
  };
}

export async function listOwnTickets(userId: string, now: Date): Promise<TicketSummary[]> {
  const tickets = await SupportTicketModel.find({ userId }).sort({ createdAt: -1 }).limit(100).lean<SupportTicketRecord[]>();
  return tickets.map((ticket) => summary(ticket, now));
}

export async function listTicketsForStaff(status: TicketStatus | "all", now: Date): Promise<TicketSummary[]> {
  const tickets = await SupportTicketModel.find(status === "all" ? {} : { status }).sort({ slaDueAt: 1 }).limit(300).lean<SupportTicketRecord[]>();
  const users = await UserModel.find({ _id: op({ $in: [...new Set(tickets.map((ticket) => ticket.userId))] }) }, { name: 1 }).lean();
  return tickets.map((ticket) => ({ ...summary(ticket, now), studentName: users.find((user) => user._id === ticket.userId)?.name ?? "Deleted user" }));
}

/** The owner or support staff. Opening a ticket as staff is logged (it shows a student's chat). */
export async function getTicket(user: SessionUser, ticketId: string, env: Env, now: Date): Promise<TicketView | null> {
  if (!z.uuid().safeParse(ticketId).success) return null;
  const ticket = await SupportTicketModel.findById(ticketId).lean<SupportTicketRecord>();
  const staff = user.permissions.has("support:manage");
  if (!ticket || (!staff && ticket.userId !== user.id)) return null;
  if (staff && ticket.userId !== user.id) await recordAudit({ actor: actorOf(user), action: "support.ticket_viewed", targetType: "supportTicket", targetId: ticket._id });
  return {
    ...summary(ticket, now),
    userId: ticket.userId,
    transcript: unseal(ticket.transcriptSealed, env),
    messages: ticket.messages.map((message) => ({ staff: message.staff, text: unseal(message.textSealed, env), at: message.at.toISOString(), mine: message.authorId === user.id })),
  };
}

// ─── Job: SLA alerts and retention ─────────────────────────────────────────

/** Hourly: alert staff about tickets close to their SLA (like leads) and delete chats past retention (KB-06). */
export async function runSupportJob(deps: Deps): Promise<{ alerted: number; conversationsDeleted: number }> {
  const now = deps.clock.now();
  const settings = await getSettings();
  const alertBefore = Math.max(1, Math.floor(settings["support.slaHours"] / 4));
  const due = await SupportTicketModel.find({ status: "open", firstResponseAt: null, slaAlertedAt: null, slaDueAt: op({ $lte: new Date(now.getTime() + alertBefore * HOUR_MS) }) }, { _id: 1, topic: 1 })
    .limit(200)
    .lean<Pick<SupportTicketRecord, "_id" | "topic">[]>();
  let alerted = 0;
  const staff = due.length ? await staffIds() : [];
  for (const ticket of due) {
    const claimed = await SupportTicketModel.updateOne({ _id: ticket._id, slaAlertedAt: null }, { $set: { slaAlertedAt: now } });
    if (claimed.modifiedCount === 0) continue;
    const ids: string[] = [];
    for (const member of staff) ids.push(...(await notify(member, "account.notice", { title: "Support question waiting", message: `A ${SUPPORT_TOPICS[ticket.topic as SupportTopic] ?? ticket.topic} question is close to its reply time.` }, deps)).deliveryIds);
    await sendQueuedEmails(ids, deps);
    await recordAudit({ actor: { type: "system", job: "support" }, action: "support.sla_alert", targetType: "supportTicket", targetId: ticket._id });
    alerted += 1;
  }
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - settings["privacy.userChatMonths"]);
  const { deletedCount } = await ConversationModel.deleteMany({ updatedAt: op({ $lt: cutoff }) });
  return { alerted, conversationsDeleted: deletedCount };
}

export const supportJobDefinition = {
  name: "jobs.support",
  access: { kind: "job" },
  input: noInput,
  handler: async (_input, ctx) => runSupportJob(ctx.deps),
} satisfies GuardDefinition<typeof noInput, { alerted: number; conversationsDeleted: number }>;
