"use server";

import { defineAction } from "@/lib/access/define-action";

import { signAsGuardianDefinition, signAsStaffDefinition, signAsStudentDefinition } from "./client-forms";

/** R100 client forms. Every action goes through the shared access check (RBAC-01). */
export const signClientForm = defineAction(signAsStudentDefinition);
export const signClientFormAsGuardian = defineAction(signAsGuardianDefinition);
export const countersignClientForm = defineAction(signAsStaffDefinition);
