"use server";

import { defineAction } from "@/lib/access/define-action";

import { closeTicketDefinition, deleteAllConversationsDefinition, deleteConversationDefinition, openTicketDefinition, replyTicketDefinition, shareConversationDefinition } from "./support";

/** KB-06 and KB-07. Every action goes through the shared access check (RBAC-01). */
export const deleteConversation = defineAction(deleteConversationDefinition);
export const deleteAllConversations = defineAction(deleteAllConversationsDefinition);
export const shareConversation = defineAction(shareConversationDefinition);
export const openSupportTicket = defineAction(openTicketDefinition);
export const replySupportTicket = defineAction(replyTicketDefinition);
export const closeSupportTicket = defineAction(closeTicketDefinition);
