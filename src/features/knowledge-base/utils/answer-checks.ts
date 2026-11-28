export type AnswerProblem = "guarantee" | "system_prompt" | "secret" | "email" | "phone" | "link" | "number" | "money";

/**
 * A general answer may not name an amount in any form, written out or not (KB-03 mixed mode).
 * Plural "thousands"/"millions" stay allowed: "thousands of students" names no amount.
 */
const MONEY = /[£$€₹¥]|\b(?:gbp|usd|eur|cad|aud|nzd|pkr|rs|pounds?|dollars?|euros?|rupees?|thousand|million|billion|lakhs?|crores?)\b/i;
const OUTCOME = "visa|admission|acceptance|offer|place|scholarship|job|approval|permit|accepted|admitted|approved|granted";
/** Everyday terms that contain the word but promise nothing (a GIC is a Canadian study-permit term). */
const SAFE_TERMS = /\bguaranteed investment certificates?\b|\b(?:bank|financial|loan|sponsor|tuition)\s+guarantees?\b/gi;
const HONEST_NEGATION =
  /\b(?:no|not|never|cannot|can't|can not|won't|will not|doesn't|does not|don't|do not|isn't|is not|aren't|are not|without|nobody can|no one can|cannot be|can't be|not be)\s+(?:any\s+|a\s+)?guarantee[ds]?\b/gi;
const PROMISES = [
  /\bguarantee[ds]?\b/i,
  /\b100\s?%\s*(?:chance|success|guarantee|approval|acceptance|sure|certain)/i,
  new RegExp(`\\b(?:will|shall)\\s+(?:definitely|certainly|surely|absolutely)\\b(?!\\s+(?:need|require|have to|want))[^.!?]{0,40}\\b(?:${OUTCOME})\\b`, "i"),
  new RegExp(`\\b(?:certain|sure|bound)\\s+to\\s+(?:get|receive|be|win)\\b[^.!?]{0,30}\\b(?:${OUTCOME})\\b`, "i"),
  /\byour\s+(?:visa|application|admission|place|offer)\s+will\s+be\s+(?:approved|accepted|granted|successful)\b/i,
  /\byou\s+will\s+(?:be\s+(?:accepted|admitted|approved|granted)|get\s+(?:a|an|the|your)?\s*(?:visa|admission|offer|place))\b/i,
];
const SECRETS = [/\bgsk_[A-Za-z0-9]{10,}/, /\bsk-[A-Za-z0-9_-]{10,}/, /\bre_[A-Za-z0-9_]{16,}/, /mongodb(?:\+srv)?:\/\//i, /\bBearer\s+[A-Za-z0-9._-]{16,}/];
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g;
const HIDDEN_EMAIL = [/[a-z0-9._-]+\s*(?:\[at\]|\(at\)|\{at\})\s*[a-z0-9-]+/, /\b[a-z0-9-]+\s+dot\s+(?:com|org|net|edu|gov|pk|uk|io|co)\b/];
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]+/g;
const BARE_DOMAIN = /\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/g;
const PHONE = /(?:\+|\b)\d[\d\s().-]{7,}\d\b/g;
const NUMBER = /\d+(?:,\d{3})*(?:\.\d+)?/g;

/** Same text to a reader, one spelling to the checks: full-width signs, hidden characters, curly quotes. */
function normalise(value: string): string {
  return value.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/[‘’ʼ]/g, "'");
}

const squash = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
const trimLink = (value: string) => value.replace(/[.,;:!?]+$/, "");
const digits = (value: string) => value.replace(/\D/g, "");

function numbersIn(value: string): string[] {
  return (value.replace(/^\s*\d+[.)]\s/gm, " ").match(NUMBER) ?? []).map((number) => number.replace(/,/g, ""));
}

/**
 * KB-02, KB-03, KB-04: the last check before anyone sees an answer. Contact
 * details, links and figures are allowed only when the cited text contains them,
 * so neither an injected instruction nor the model can add a fee or a scam link.
 * A general answer (`general: true`) has no source text, so it can't contain any
 * figure, link or contact detail at all, nor an amount of money in words.
 */
export function answerProblem(answer: string, context: { sourceText: string; systemLines: readonly string[]; general?: boolean }): AnswerProblem | null {
  const text = normalise(answer);
  if (context.general && MONEY.test(text)) return "money";
  const withoutSafe = text.replace(SAFE_TERMS, " ").replace(HONEST_NEGATION, " ");
  if (PROMISES.some((pattern) => pattern.test(withoutSafe))) return "guarantee";
  const flat = squash(text);
  if (context.systemLines.some((line) => line.length >= 30 && flat.includes(squash(normalise(line))))) return "system_prompt";
  if (SECRETS.some((pattern) => pattern.test(text))) return "secret";

  const source = normalise(context.sourceText).toLowerCase();
  const lower = text.toLowerCase();
  if ((lower.match(EMAIL) ?? []).some((email) => !source.includes(email))) return "email";
  if (HIDDEN_EMAIL.some((pattern) => pattern.test(lower))) return "email";
  if ((lower.match(LINK) ?? []).some((link) => !source.includes(trimLink(link)))) return "link";
  if ((lower.match(BARE_DOMAIN) ?? []).some((domain) => !source.includes(domain))) return "link";
  const sourceDigits = digits(source);
  if ((text.match(PHONE) ?? []).some((phone) => digits(phone).length >= 9 && !sourceDigits.includes(digits(phone)))) return "phone";
  const known = new Set(numbersIn(normalise(context.sourceText)));
  if (numbersIn(text).some((number) => !known.has(number))) return "number";
  return null;
}
