/**
 * UNI-05: the AI summary may only name universities from the returned results.
 * Two checks: the names the model says it used, and any institution-like name
 * found in the text itself (so it can't name one and leave it off the list).
 */
const INSTITUTION_WORDS = "University|College|Institute|Polytechnic|Academy|School";
const NAME_PATTERN = new RegExp(
  [
    // "University of Leeds", "Institute of Technology Carlow"
    `\\b(?:${INSTITUTION_WORDS})(?:\\s+(?:of|for|and|the|[A-Z][\\w'&.-]*))*\\s+[A-Z][\\w'&.-]*`,
    // "Harvard University", "King's College London"
    `(?:[A-Z][\\w'&.-]*\\s+)+(?:${INSTITUTION_WORDS})\\b`,
  ].join("|"),
  "g",
);

function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isKnown(candidate: string, allowed: readonly string[]): boolean {
  const name = normalise(candidate);
  if (!name) return true;
  return allowed.some((known) => {
    const target = normalise(known);
    return target.includes(name) || name.includes(target);
  });
}

/** Institution-like names written in a piece of text. */
export function namesIn(text: string): string[] {
  return [...text.matchAll(NAME_PATTERN)].map((match) => match[0].trim().replace(/[.,;:!?]+$/, ""));
}

/** True when every university named (declared or written) is one of `allowed`. */
export function isGrounded(summary: string, declared: readonly string[], allowed: readonly string[]): boolean {
  return [...declared, ...namesIn(summary)].every((name) => isKnown(name, allowed));
}
