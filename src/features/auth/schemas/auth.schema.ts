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
});

/** AUTH-03 sign-in form. `turnstileToken` is only needed after many failed attempts from one IP. */
export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(128, "Use 128 characters or fewer"),
  turnstileToken: z.string().trim().max(2048).optional(),
});

/** AUTH-02 resend verification email. */
export const resendVerificationSchema = z.object({
  email: emailSchema,
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;

/** Whole years between `dateOfBirth` (YYYY-MM-DD) and `today`, using UTC calendar dates. */
export function ageOn(dateOfBirth: string, today: Date): number {
  const [year, month, day] = dateOfBirth.split("-").map(Number) as [number, number, number];
  let age = today.getUTCFullYear() - year;
  const beforeBirthday = today.getUTCMonth() + 1 < month || (today.getUTCMonth() + 1 === month && today.getUTCDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

/** AUTH-01: age 13–100 at sign-up. */
export const MIN_SIGN_UP_AGE = 13;
export const MAX_SIGN_UP_AGE = 100;
