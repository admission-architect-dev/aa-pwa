import type { ClientFormTemplate } from "./templates";

/**
 * R149: nobody signs a form whose wording still has blanks. This is worked out
 * from the wording itself, so publishing a completed version lifts the block
 * with nothing else to switch.
 */

/** What a student sees in place of the form, and what the server answers. */
export const NOT_READY_MESSAGE = "This form isn't ready to sign yet. We're still finishing some of its wording, so you don't need to do anything for now. You'll be able to sign it here once it's ready.";

/** A form the student already signed, waiting for a parent or staff, on wording that still has blanks. */
export const PAUSED_MESSAGE = "This form is paused. Some of its wording isn't finished, so nobody can add a signature. You can still read it here.";

const BLANK = /\[[^\]]*\b(?:to be confirmed|TBC)\b[^\]]*\]|\bto be confirmed\b|\bTBC\b/gi;

/** Every string a signer reads, wherever it sits in the template (so a new kind of text is covered too). */
function wordingOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(wordingOf);
  return [];
}

/** The unfilled placeholders in the wording: listed ones, plus any "to be confirmed" or "TBC" nobody listed. */
export function blanksIn({ toBeConfirmed, ...signed }: ClientFormTemplate): string[] {
  const wording = wordingOf(signed);
  const listed = toBeConfirmed.filter((blank) => wording.some((text) => text.includes(blank)));
  const found = wording.flatMap((text) => text.match(BLANK) ?? []);
  return [...new Set([...listed, ...found])];
}

export function isReadyToSign(template: ClientFormTemplate): boolean {
  return blanksIn(template).length === 0;
}

export type UnfinishedForm = { title: string; missing: string[] };

/** For staff: the forms students can't sign yet, and what is still missing from each. */
export function unfinishedForms(templates: readonly ClientFormTemplate[]): UnfinishedForm[] {
  return templates
    .map((template) => ({ title: template.title, missing: blanksIn(template).map((blank) => blank.replace(/^\[|\]$/g, "").replace(/\s*\b(?:to be confirmed|TBC)\b/i, "").trim() || blank) }))
    .filter((form) => form.missing.length > 0);
}
