"use server";

import { defineAction } from "@/lib/access/define-action";

import {
  resendVerificationDefinition,
  signInDefinition,
  signOutDefinition,
  signUpDefinition,
  verifyEmailDefinition,
} from "./auth-flows";

/** AUTH-01, AUTH-02, AUTH-03. Every action goes through the shared access check (RBAC-01). */
export const signUp = defineAction(signUpDefinition);
export const verifyEmail = defineAction(verifyEmailDefinition);
export const resendVerification = defineAction(resendVerificationDefinition);
export const signIn = defineAction(signInDefinition);
export const signOut = defineAction(signOutDefinition);
