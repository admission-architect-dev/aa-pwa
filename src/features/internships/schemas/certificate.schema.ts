import { z } from "zod";

/**
 * Shape check for a certificate ID taken from the URL.
 * ASSUMPTION: the real ID format is not defined by the backend contract yet.
 * This only rejects obviously invalid input; tighten it once the format is known.
 */
export const certificateIdSchema = z
  .string()
  .trim()
  .min(4)
  .max(64)
  .regex(/^[A-Za-z0-9-]+$/);
