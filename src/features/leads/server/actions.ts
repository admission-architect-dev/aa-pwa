"use server";

import { defineAction } from "@/lib/access/define-action";

import { unsubscribeLeadDefinition } from "./lead-consent";
import { changeLeadStatusDefinition } from "./lead-staff";
import { joinWaitlistDefinition, submitLeadDefinition } from "./lead-submit";

/** LEAD-01 to LEAD-04. Every action goes through the shared access check (RBAC-01). */
export const submitEnquiry = defineAction(submitLeadDefinition);
export const joinWaitlist = defineAction(joinWaitlistDefinition);
export const changeLeadStatus = defineAction(changeLeadStatusDefinition);
export const unsubscribeFromMarketing = defineAction(unsubscribeLeadDefinition);
