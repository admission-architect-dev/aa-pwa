"use server";

import { allowExtraAttemptDefinition, giveTestAccessDefinition, removeTestAccessDefinition } from "@/features/mock-engine/server/practice-access";
import { defineAction } from "@/lib/access/define-action";

import { changeRoleDefinition, resetTwoStepDefinition, setMentorJobsDefinition, setUserStatusDefinition } from "./admin-users";

/** ADM user management. Every action goes through the shared access check (RBAC-01) and is audited (ADM-02). */
export const setUserStatus = defineAction(setUserStatusDefinition);
export const setMentorJobs = defineAction(setMentorJobsDefinition);
export const changeUserRole = defineAction(changeRoleDefinition);
export const resetUserTwoStep = defineAction(resetTwoStepDefinition);
export const giveTestAccess = defineAction(giveTestAccessDefinition);
export const removeTestAccess = defineAction(removeTestAccessDefinition);
export const allowExtraAttempt = defineAction(allowExtraAttemptDefinition);
