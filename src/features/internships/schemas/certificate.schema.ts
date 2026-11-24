import { z } from "zod";

/** VINT-07: a certificate ID is 128 random bits in base32 (26 letters A–Z and digits 2–7). */
export const certificateIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z2-7]{26}$/);
