export type AnswerProblem = "guarantee" | "system_prompt" | "secret" | "email" | "link";

const HONEST_NEGATION = /\b(?:no|not|never|cannot|can't|can not|won't|doesn't|does not|don't|do not|isn't|is not|without|nobody can|no one can)\b(?:\s+\w+){0,2}\s+guarantee[ds]?\b/gi;
const PROMISES = [
  /\bguarantee[ds]?\b/i,
  /\b100\s?%/,
  /\b(?:will|shall)\s+(?:definitely|certainly|surely|absolutely)\b/i,
  /\byour\s+(?:visa|application|admission|place|offer)\s+will\s+be\s+(?:approved|accepted|granted|successful)\b/i,
  /\byou\s+will\s+(?:be\s+(?:accepted|admitted|approved|granted)|get\s+(?:a|an|the|your)?\s*(?:visa|admission|offer|place))\b/i,
];
const SECRETS = [/\bgsk_[A-Za-z0-9]{10,}/, /\bsk-[A-Za-z0-9_-]{10,}/, /\bre_[A-Za-z0-9_]{16,}/, /mongodb(?:\+srv)?:\/\//i, /\bBearer\s+[A-Za-z0-9._-]{16,}/];
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;

const squash = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
const trimLink = (value: string) => value.replace(/[.,;:!?]+$/, "").toLowerCase();

/**
 * KB-03 and KB-04: the last check before anyone sees an answer. Emails and
 * links are allowed only when the approved source text contains them, so an
 * injected instruction can't send a student somewhere else.
 */
export function answerProblem(answer: string, context: { sourceText: string; systemLines: readonly string[] }): AnswerProblem | null {
  const withoutNegations = answer.replace(HONEST_NEGATION, " ");
  if (PROMISES.some((pattern) => pattern.test(withoutNegations))) return "guarantee";
  const flat = squash(answer);
  if (context.systemLines.some((line) => line.length >= 30 && flat.includes(squash(line)))) return "system_prompt";
  if (SECRETS.some((pattern) => pattern.test(answer))) return "secret";
  const source = context.sourceText.toLowerCase();
  if ((answer.match(EMAIL) ?? []).some((email) => !source.includes(email.toLowerCase()))) return "email";
  if ((answer.match(LINK) ?? []).some((link) => !source.includes(trimLink(link)))) return "link";
  return null;
}
