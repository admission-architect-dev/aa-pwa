"use server";

import { defineAction } from "@/lib/access/define-action";

import { saveSampleAnswersDefinition, startSampleDefinition, submitSampleDefinition } from "./sample-attempts";
import { claimSampleDefinition, dismissSampleDefinition } from "./sample-claim";

/** MOCK-13. Every action goes through the shared access check (RBAC-01). */
export const startSample = defineAction(startSampleDefinition);
export const saveSampleAnswers = defineAction(saveSampleAnswersDefinition);
export const submitSample = defineAction(submitSampleDefinition);
export const claimSample = defineAction(claimSampleDefinition);
export const dismissSample = defineAction(dismissSampleDefinition);
