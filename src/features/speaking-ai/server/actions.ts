"use server";

import { defineAction } from "@/lib/access/define-action";

import { deleteRecordingsDefinition, savePromptDefinition, setPromptStatusDefinition, startSpeakingDefinition, submitSpeakingDefinition } from "./speaking";

/** SPEAK-01 to SPEAK-06. Every action goes through the shared access check (RBAC-01). */
export const startSpeaking = defineAction(startSpeakingDefinition);
export const submitSpeaking = defineAction(submitSpeakingDefinition);
export const deleteRecordings = defineAction(deleteRecordingsDefinition);
export const saveSpeakingPrompt = defineAction(savePromptDefinition);
export const setSpeakingPromptStatus = defineAction(setPromptStatusDefinition);
