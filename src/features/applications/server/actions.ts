"use server";

import { defineAction } from "@/lib/access/define-action";

import {
  approveChecklistItemDefinition,
  createApplicationDefinition,
  createCalendarFeedDefinition,
  deleteApplicationDefinition,
  revokeCalendarFeedDefinition,
  updateApplicationDefinition,
} from "./applications";

/** APP-01 to APP-04. Every action goes through the shared access check (RBAC-01). */
export const createApplication = defineAction(createApplicationDefinition);
export const updateApplication = defineAction(updateApplicationDefinition);
export const deleteApplication = defineAction(deleteApplicationDefinition);
export const approveChecklistItem = defineAction(approveChecklistItemDefinition);
export const createCalendarFeed = defineAction(createCalendarFeedDefinition);
export const revokeCalendarFeed = defineAction(revokeCalendarFeedDefinition);
