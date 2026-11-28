import { Schema } from "mongoose";

import { ID_FIELD } from "@/lib/db/base-schema";
import { defineModel } from "@/lib/db/connect";
import type { AssistantReply } from "@/features/knowledge-base/server/assistant-answer";

/**
 * KB-06: a signed-in user's saved assistant conversation. Message text is
 * sealed with the app secret (encrypted at rest on top of Atlas encryption);
 * only the owner, and their mentors when shared, can read it.
 */
export type ChatTurnRecord = { questionSealed: string; answerSealed: string; status: AssistantReply["status"]; citations: { title: string; href: string }[]; at: Date };

export type ConversationRecord = {
  _id: string;
  userId: string;
  /** First question, sealed, for the history list. */
  titleSealed: string;
  turns: ChatTurnRecord[];
  sharedWithMentors: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const turnSchema = new Schema<ChatTurnRecord>(
  {
    questionSealed: { type: String, required: true },
    answerSealed: { type: String, required: true },
    status: { type: String, required: true, enum: ["answered", "general", "unknown", "unavailable"] },
    citations: { type: [new Schema({ title: String, href: String }, { _id: false })], default: [] },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const conversationSchema = new Schema<ConversationRecord>(
  {
    _id: ID_FIELD,
    userId: { type: String, required: true },
    titleSealed: { type: String, required: true },
    turns: { type: [turnSchema], default: [] },
    sharedWithMentors: { type: Boolean, default: false },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "assistantConversations", versionKey: false, strict: true },
);
conversationSchema.index({ userId: 1, updatedAt: -1 });
conversationSchema.index({ updatedAt: 1 });

export const ConversationModel = defineModel<ConversationRecord>("AssistantConversation", conversationSchema);

export const TICKET_STATUSES = ["open", "answered", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_PRIORITIES = ["normal", "high"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

/** KB-07: a human handoff. The transcript is a sealed copy taken when the ticket was opened. */
export type SupportTicketRecord = {
  _id: string;
  userId: string;
  conversationId: string | null;
  topic: string;
  priority: TicketPriority;
  status: TicketStatus;
  transcriptSealed: string;
  messages: { authorId: string; staff: boolean; textSealed: string; at: Date }[];
  assignedTo: string | null;
  slaDueAt: Date;
  slaAlertedAt: Date | null;
  firstResponseAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const ticketSchema = new Schema<SupportTicketRecord>(
  {
    _id: ID_FIELD,
    userId: { type: String, required: true },
    conversationId: { type: String, default: null },
    topic: { type: String, required: true },
    priority: { type: String, required: true, enum: TICKET_PRIORITIES },
    status: { type: String, required: true, enum: TICKET_STATUSES },
    transcriptSealed: { type: String, required: true },
    messages: { type: [new Schema({ authorId: String, staff: Boolean, textSealed: String, at: Date }, { _id: false })], default: [] },
    assignedTo: { type: String, default: null },
    slaDueAt: { type: Date, required: true },
    slaAlertedAt: { type: Date, default: null },
    firstResponseAt: { type: Date, default: null },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "supportTickets", versionKey: false, strict: true },
);
ticketSchema.index({ userId: 1, createdAt: -1 });
ticketSchema.index({ status: 1, slaAlertedAt: 1, slaDueAt: 1 });

export const SupportTicketModel = defineModel<SupportTicketRecord>("SupportTicket", ticketSchema);
