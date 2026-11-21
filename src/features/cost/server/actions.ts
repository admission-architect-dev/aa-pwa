"use server";

import { defineAction } from "@/lib/access/define-action";

import { publishCostDraftDefinition, saveCostDraftDefinition } from "./cost-admin";

/** COST-01, Super Admin only. Every action goes through the shared access check (RBAC-01). */
export const saveCostDraft = defineAction(saveCostDraftDefinition);
export const publishCostDraft = defineAction(publishCostDraftDefinition);
