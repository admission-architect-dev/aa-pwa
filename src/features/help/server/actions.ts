"use server";

import { defineAction } from "@/lib/access/define-action";

import { completeWalkthroughDefinition, saveTipDefinition } from "./help";

/** HELP-03. Every action goes through the shared access check (RBAC-01). */
export const completeWalkthrough = defineAction(completeWalkthroughDefinition);
export const saveTip = defineAction(saveTipDefinition);
