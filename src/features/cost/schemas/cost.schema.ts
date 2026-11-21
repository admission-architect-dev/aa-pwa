import { z } from "zod";

const KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;
const keySchema = z.string().regex(KEY_PATTERN, "Choose one of the listed answers");

/** COST-02: the client sends choices only. Amounts always come from the stored rates. */
export const calculateCostSchema = z.object({
  country: z.literal("GB", "Only the UK is available right now"),
  cityTier: z.string().regex(KEY_PATTERN, "Choose where you'll live"),
  selections: z.record(keySchema, keySchema).refine((value) => Object.keys(value).length <= 40, "Too many answers"),
});
export type CalculateCostInput = z.output<typeof calculateCostSchema>;

/** A rate cell in the editor: "question:option:tier". */
export const AMOUNT_KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}:[a-z][a-z0-9_]{0,39}:[a-z][a-z0-9_]{0,39}$/;

/** A draft may be incomplete; publishing checks that every amount is present. */
export const saveCostDraftSchema = z.object({
  sourceNote: z.string().trim().max(500, "Use 500 characters or fewer"),
  effectiveDate: z.union([z.literal(""), z.iso.date("Enter a valid date")]),
  amounts: z
    .record(z.string().regex(AMOUNT_KEY_PATTERN), z.string().trim().max(12))
    .refine((value) => Object.keys(value).length <= 200, "Too many amounts"),
  /** What this editor loaded, so a stale tab can't overwrite newer work. */
  baseVersion: z.number().int().min(1).nullable(),
  baseDraftUpdatedAt: z.iso.datetime().nullable(),
});
export type SaveCostDraftInput = z.output<typeof saveCostDraftSchema>;
