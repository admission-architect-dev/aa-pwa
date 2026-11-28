"use server";

import { defineAction } from "@/lib/access/define-action";

import { askDefinition, practiceDefinition } from "./tutor";

/** KB-09. Every action goes through the shared access check (RBAC-01). */
export const tutorPractice = defineAction(practiceDefinition);
export const tutorAsk = defineAction(askDefinition);
