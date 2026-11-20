"use server";

import { defineAction } from "@/lib/access/define-action";

import {
  resendVerificationDefinition,
  signInDefinition,
  signOutDefinition,
  signUpDefinition,
  verifyEmailDefinition,
} from "./auth-flows";
import { finishAccountDefinition, linkGoogleDefinition, startGoogleSignInDefinition } from "./google-flows";
import { approveGuardianConsentDefinition, declineGuardianConsentDefinition, guardianInviteInfoDefinition, inviteGuardianDefinition } from "./guardian-flows";
import { confirmMfaEnrollmentDefinition, startMfaEnrollmentDefinition, verifyMfaDefinition } from "./mfa-flows";
import {
  changePasswordDefinition,
  listDevicesDefinition,
  refreshSessionDefinition,
  requestPasswordResetDefinition,
  resetPasswordDefinition,
  signOutDeviceDefinition,
  signOutEverywhereDefinition,
} from "./session-flows";

/** AUTH-01 to AUTH-07 (AUTH-04: Google). Every action goes through the shared access check (RBAC-01). */
export const signUp = defineAction(signUpDefinition);
export const verifyEmail = defineAction(verifyEmailDefinition);
export const resendVerification = defineAction(resendVerificationDefinition);
export const signIn = defineAction(signInDefinition);
export const signOut = defineAction(signOutDefinition);
export const listDevices = defineAction(listDevicesDefinition);
export const signOutDevice = defineAction(signOutDeviceDefinition);
export const signOutEverywhere = defineAction(signOutEverywhereDefinition);
export const changePassword = defineAction(changePasswordDefinition);
export const requestPasswordReset = defineAction(requestPasswordResetDefinition);
export const resetPassword = defineAction(resetPasswordDefinition);
export const refreshSession = defineAction(refreshSessionDefinition);
export const startGoogleSignIn = defineAction(startGoogleSignInDefinition);
export const linkGoogle = defineAction(linkGoogleDefinition);
export const finishAccount = defineAction(finishAccountDefinition);
export const startMfaEnrollment = defineAction(startMfaEnrollmentDefinition);
export const confirmMfaEnrollment = defineAction(confirmMfaEnrollmentDefinition);
export const verifyMfa = defineAction(verifyMfaDefinition);
export const inviteGuardian = defineAction(inviteGuardianDefinition);
export const guardianInviteInfo = defineAction(guardianInviteInfoDefinition);
export const approveGuardianConsent = defineAction(approveGuardianConsentDefinition);
export const declineGuardianConsent = defineAction(declineGuardianConsentDefinition);
