import { z } from "zod";

/**
 * An electronic signature (R100): the signer's typed full name, plus either a
 * signature drawn on screen (stored as pen strokes, not an image, so it can be
 * redrawn sharply in the PDF) or the typed name adopted as their signature.
 * Pad coordinates are whole numbers inside a 600 × 200 box.
 */
export const PAD_WIDTH = 600;
export const PAD_HEIGHT = 200;
export const MAX_STROKES = 60;
export const MAX_POINTS = 4000;

export const ESIGN_STATEMENT =
  "I agree that my typed name and the signature above are my electronic signature on this form, and that they have the same effect as signing it by hand.";

const point = z.tuple([z.number().int().min(0).max(PAD_WIDTH), z.number().int().min(0).max(PAD_HEIGHT)]);
const stroke = z.array(point).min(1).max(MAX_POINTS);

export const signatureInput = z
  .object({
    /** The signer's full name, typed. */
    name: z
      .string()
      .transform((value) => value.trim().replace(/\s+/g, " "))
      .pipe(z.string().min(2, "Type your full name.").max(120, "Use 120 characters or fewer.")),
    method: z.enum(["drawn", "typed"]),
    strokes: z.array(stroke).max(MAX_STROKES).default([]),
    /** The e-signature statement must be ticked. */
    agree: z.literal(true, { error: "Tick the box to confirm this is your signature." }),
  })
  .superRefine((value, ctx) => {
    if (value.method !== "drawn") return;
    const points = value.strokes.reduce((sum, s) => sum + s.length, 0);
    if (points > MAX_POINTS) ctx.addIssue({ code: "custom", path: ["strokes"], message: "That signature is too detailed. Clear it and sign again." });
    if (points < 5) ctx.addIssue({ code: "custom", path: ["strokes"], message: "Draw your signature in the box, or choose to type it." });
  });

export type SignatureInput = z.output<typeof signatureInput>;
export type Strokes = SignatureInput["strokes"];
