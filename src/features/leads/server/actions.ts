"use server";

import { defineAction } from "@/lib/access/define-action";

import { joinWaitlistDefinition, submitLeadDefinition } from "./lead-submit";

/** LEAD-01. Every action goes through the shared access check (RBAC-01). */
export const submitEnquiry = defineAction(submitLeadDefinition);
export const joinWaitlist = defineAction(joinWaitlistDefinition);
