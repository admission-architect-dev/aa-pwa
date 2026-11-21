"use server";

import { defineAction } from "@/lib/access/define-action";

import { askAssistantDefinition } from "./assistant-action";

/** KB-05. Goes through the shared access check (RBAC-01). */
export const askAssistant = defineAction(askAssistantDefinition);
