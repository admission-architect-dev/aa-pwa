import { z } from "zod";

import { countryCodeSchema, emailSchema, personNameSchema } from "@/lib/validation/common";

/**
 * AUTH-01 password rule: 10–128 characters, no forced composition rules
 * (the breached-password check runs on the server). Passwords are never
 * trimmed: spaces are allowed and meaningful.
 */
export const newPasswordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Use 128 characters or fewer");

/** A calendar date as YYYY-MM-DD. The age range (13–100) is checked on the server against the app clock. */
export const dateOfBirthSchema = z.string().trim().pipe(z.iso.date("Enter a valid date"));

/** AUTH-01 / SRD 3.3 sign-up form. The Terms version accepted is set by the server, never sent by the client. */
export const signUpSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  password: newPasswordSchema,
  dateOfBirth: dateOfBirthSchema,
  countryCode: countryCodeSchema,
  acceptTerms: z.literal(true, "Accept the Terms and Privacy Policy to continue"),
  /** The page to come back to after confirming the email and logging in (checked by isSafeNextPath). A bad one is ignored. */
  next: z.string().trim().max(300).optional().catch(undefined),
});

/** AUTH-03 sign-in form. `turnstileToken` is only needed after many failed attempts from one IP. */
export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(128, "Use 128 characters or fewer"),
  turnstileToken: z.string().trim().max(2048).optional(),
  /** QA #35: the page to return to after login (checked by nextPathFor). */
  next: z.string().trim().max(300).optional(),
});

/** AUTH-02 resend verification email. */
export const resendVerificationSchema = z.object({
  email: emailSchema,
  next: z.string().trim().max(300).optional().catch(undefined),
});

/** AUTH-04 "Finish your account": the sign-up details Google doesn't give us (SRD 3.3 step 1). */
export const finishAccountSchema = signUpSchema.pick({ name: true, dateOfBirth: true, countryCode: true, acceptTerms: true });

/**
 * AUTH-04: what Google sends to /api/auth/callback/google. Unknown fields are
 * refused by the shared access check, so this lists every parameter Google
 * documents for the web redirect; Better Auth re-checks the ones it uses.
 */
export const googleCallbackQuerySchema = z.object({
  code: z.string().trim().min(1).max(2048).optional(),
  state: z.string().trim().min(1).max(512).optional(),
  error: z.string().trim().min(1).max(100).optional(),
  error_description: z.string().trim().max(500).optional(),
  scope: z.string().trim().max(1000).optional(),
  authuser: z.string().trim().max(10).optional(),
  prompt: z.string().trim().max(50).optional(),
  hd: z.string().trim().max(253).optional(),
  iss: z.string().trim().max(100).optional(),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;

export { ageOn } from "@/lib/time/age";

/** AUTH-01: age 13–100 at sign-up. */
export const MIN_SIGN_UP_AGE = 13;
export const MAX_SIGN_UP_AGE = 100;
