import { z } from "zod";

/**
 * Shared input rules. Values are trimmed/normalised first, then validated.
 * Features build their input schemas from these, so every form agrees.
 */

/** Letters (any script), spaces, hyphens and apostrophes. */
export const NAME_PATTERN = /^[\p{L}][\p{L}\p{M} '’-]*$/u;

export const personNameSchema = z
  .string()
  .trim()
  .min(2, "Enter your full name")
  .max(100, "Use 100 characters or fewer")
  .regex(NAME_PATTERN, "Use letters, spaces, hyphens or apostrophes");

/** Trimmed and lower-cased before validating, so a stray space isn't rejected. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address").max(254, "Use 254 characters or fewer"));

/**
 * A key that is safe to use in a MongoDB document or filter: no leading `$`
 * (operators) and no `.` (nested paths). SRD 2.4: "reject keys starting with $
 * or containing dots in user input". Use it for every z.record() key.
 */
export const safeKeySchema = z
  .string()
  .min(1)
  .max(64)
  .refine((key) => !key.startsWith("$") && !key.includes("."), "This key isn't allowed");

/** ISO 3166-1 alpha-2, upper-cased. */
export const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^[A-Z]{2}$/, "Use a 2-letter country code, e.g. PK"));
