"use server";

import { defineAction } from "@/lib/access/define-action";

import { explainDefinition, getReportDefinition, publishBankDefinition, submitTestDefinition, unlockReportDefinition } from "./psy";

/** PSY-01 to PSY-03. Every action goes through the shared access check (RBAC-01). */
export const submitCareerTest = defineAction(submitTestDefinition);
export const getCareerReport = defineAction(getReportDefinition);
export const unlockCareerReport = defineAction(unlockReportDefinition);
export const explainCareerReport = defineAction(explainDefinition);
export const publishCareerTestBank = defineAction(publishBankDefinition);
