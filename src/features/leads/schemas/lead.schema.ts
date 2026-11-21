import { z } from "zod";

import { toPlainText } from "@/lib/text/plain-text";
import { emailSchema, personNameSchema } from "@/lib/validation/common";

import { LEAD_DESTINATIONS, LEAD_LEVELS } from "../constants/lead.constants";

const E164_PATTERN = /^\+[1-9]\d{6,14}$/;

const utmValue = z
  .string()
  .trim()
  .max(100)
  .transform((value) => toPlainText(value))
  .optional();

export const utmSchema = z.object({ source: utmValue, medium: utmValue, campaign: utmValue }).optional();

const destinationSchema = z.enum(LEAD_DESTINATIONS, { error: "Choose where you want to study" });

const contactConsentSchema = z.boolean().refine((value) => value, "Please allow us to contact you about this");

const turnstileTokenSchema = z.string({ error: "Complete the security check" }).trim().min(1, "Complete the security check").max(2048);

/** LEAD-01: the full enquiry form. Values are trimmed and normalised before validation. */
export const enquirySchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  phone: z
    .string()
    .trim()
    .transform((value) => (value === "" ? undefined : value))
    .pipe(z.string().regex(E164_PATTERN, "Use international format, e.g. +923001234567").optional())
    .optional(),
  destination: destinationSchema,
  level: z.enum(LEAD_LEVELS, { error: "Choose a study level" }),
  message: z
    .string()
    .max(2000, "Use 2,000 characters or fewer")
    .transform((value) => toPlainText(value))
    .pipe(z.string().min(1, "Tell us a little about what you need")),
  contactConsent: contactConsentSchema,
  marketingConsent: z.boolean().default(false),
  utm: utmSchema,
  turnstileToken: turnstileTokenSchema,
});

/** The short launch waitlist form (decision 2026-11-21). */
export const waitlistSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  destination: destinationSchema,
  contactConsent: contactConsentSchema,
  marketingConsent: z.boolean().default(false),
  utm: utmSchema,
  turnstileToken: turnstileTokenSchema,
});

export type EnquiryInput = z.output<typeof enquirySchema>;
export type WaitlistInput = z.output<typeof waitlistSchema>;
