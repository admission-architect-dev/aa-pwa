import type { FeeCurrency, Level } from "./constants/university.constants";

/**
 * UNI-01 matching: hard filters, then a weighted score, then Reach / Target /
 * Safe. Pure and deterministic (same data and input, same order), so it's
 * unit tested without a database.
 */
export const SUBJECTS = {
  "computer-science": { label: "Computer science and IT", keywords: ["computer science", "data science", "computer", "computing", "software", "it", "information technology", "data", "artificial intelligence", "ai", "cyber", "programming"] },
  business: { label: "Business and management", keywords: ["business", "management", "mba", "finance", "accounting", "marketing", "economics", "commerce", "bba"] },
  engineering: { label: "Engineering", keywords: ["engineering", "mechanical", "electrical", "civil", "chemical", "aerospace", "robotics"] },
  medicine: { label: "Medicine and health", keywords: ["medicine", "mbbs", "medical", "nursing", "pharmacy", "health", "dentistry", "public health"] },
  law: { label: "Law", keywords: ["law", "llb", "llm", "legal"] },
  arts: { label: "Arts and humanities", keywords: ["art", "arts", "design", "history", "english", "literature", "philosophy", "music", "media"] },
  social: { label: "Social sciences", keywords: ["psychology", "sociology", "politics", "international relations", "social", "education"] },
  science: { label: "Natural sciences", keywords: ["biology", "chemistry", "physics", "mathematics", "maths", "science", "environmental"] },
  architecture: { label: "Architecture and built environment", keywords: ["architecture", "planning", "construction"] },
} as const;
export type SubjectKey = keyof typeof SUBJECTS;
export const SUBJECT_KEYS = Object.keys(SUBJECTS) as [SubjectKey, ...SubjectKey[]];

const KEYWORDS = SUBJECT_KEYS.flatMap((key) => SUBJECTS[key].keywords.map((keyword) => ({ key, keyword }))).sort((a, b) => b.keyword.length - a.keyword.length);

/**
 * Free text ("MS in Data Science") → the subjects it mentions. Longer phrases win:
 * once "computer science" matches, its words can't also match "science".
 */
export function subjectsFor(major: string): SubjectKey[] {
  let text = ` ${major.toLowerCase().replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ")} `;
  const found = new Set<SubjectKey>();
  for (const { key, keyword } of KEYWORDS) {
    for (const form of [` ${keyword} `, ` ${keyword}s `]) {
      if (text.includes(form)) {
        found.add(key);
        text = text.replaceAll(form, " | ");
      }
    }
  }
  return SUBJECT_KEYS.filter((key) => found.has(key));
}

export type MatchCourse = {
  id: string;
  /** Course title, used only to put title matches first. */
  name: string;
  universityName: string;
  country: string;
  level: Level;
  /** null = not mapped yet: only matches when no subject is chosen. */
  subject: SubjectKey | null;
  /** null = fee not known yet: never filtered out by budget, scored as neutral. */
  tuitionMinor: number | null;
  currency: FeeCurrency | null;
  intakes: number[];
  minIelts: number | null;
  /** Academic requirement as a percentage (0–100); null = none stated. */
  minPercent: number | null;
  /** Best (lowest) published rank, or null. */
  bestRank: number | null;
};

export type MatchInput = {
  countries: string[];
  level: Level;
  subjects: SubjectKey[];
  /** Student grade as a percentage (CGPA scaled), or null. */
  percent: number | null;
  budget: { minMinor: number; maxMinor: number; currency: FeeCurrency } | null;
  ielts: number | null;
  intakeMonth: number | null;
  /** What the student typed as their subject; titles containing it come first. */
  titleQuery?: string;
  /** R157: words every title must contain (titleWordsFor), when the typed words aren't a known subject. */
  titleWords?: readonly string[];
};

export type Weights = { academic: number; budget: number; ranking: number; intake: number };
/** PKR for one unit of each currency (PKR itself is 1). */
export type Rates = Record<FeeCurrency, number>;
/** "unknown" when grades can't be compared (QA #39): never a guessed "target". */
export type Fit = "reach" | "target" | "safe" | "unknown";
export type Match = { id: string; score: number; fit: Fit; reasons: string[]; /** 2 title has the typed words, 1 title has a subject word, 0 neither. */ titleTier: number };

export const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * QA 17 Dec: "Computer science" put "BA Concept Art…" first. Titles containing the typed words rank
 * first, then titles with a word from the searched subjects, then the rest. Returned as regex sources
 * (letters, digits and spaces only, escaped) so MongoDB and matchCourses apply exactly the same rule.
 */
export function titlePatterns(titleQuery: string | undefined, subjects: readonly SubjectKey[]): { phrase: string | null; keyword: string | null } {
  const words = (titleQuery ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const phrase = words.length >= 3 ? `\\b${words.split(" ").map(escapeRegex).join("\\s+")}` : null;
  const keywords = [...new Set(subjects.flatMap((key) => SUBJECTS[key].keywords))].map((keyword) => keyword.split(" ").map(escapeRegex).join("\\s+"));
  const keyword = keywords.length > 0 ? `\\b(?:${keywords.join("|")})s?\\b` : null;
  return { phrase, keyword };
}

export function titleTier(name: string, patterns: { phrase: string | null; keyword: string | null }): number {
  if (patterns.phrase && new RegExp(patterns.phrase, "i").test(name)) return 2;
  if (patterns.keyword && new RegExp(patterns.keyword, "i").test(name)) return 1;
  return 0;
}

/** Words that say which degree or are only glue, not what is studied. */
const NOT_SUBJECT_WORDS = new Set(["and", "the", "for", "with", "bsc", "msc", "beng", "meng", "llb", "llm", "phd", "hnd", "bachelor", "master", "hons", "honour", "degree", "course"]);

/**
 * R157: the words to look for in course titles when `subjectsFor` knows none of them ("MSc in
 * Sports Journalism" → sport, journalism). A plural s is dropped because titles match from the
 * start of a word, so "sport" finds both. Empty = nothing to look for.
 */
export function titleWordsFor(major: string): string[] {
  const words = major
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((word) => (word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word));
  return [...new Set(words)].filter((word) => word.length >= 3 && !NOT_SUBJECT_WORDS.has(word));
}

/** One regex source per word, so MongoDB and matchCourses filter titles by the same rule. */
export const titleWordPatterns = (words: readonly string[]) => words.map((word) => `\\b${escapeRegex(word)}`);

/** The reason given when grades can't be compared; the fit is then "unknown". */
export const NO_GRADE_REASON = "No grade comparison possible: the requirement or your grade isn't known.";

/** CGPA on any scale → percentage. */
export function toPercent(score: number, scale: "cgpa_4" | "cgpa_5" | "cgpa_10" | "percentage"): number {
  const max = { cgpa_4: 4, cgpa_5: 5, cgpa_10: 10, percentage: 100 }[scale];
  return Math.round((score / max) * 1000) / 10;
}

export function toPkr(minor: number, currency: FeeCurrency, rates: Rates): number {
  return minor * rates[currency];
}

export function matchCourses(courses: readonly MatchCourse[], input: MatchInput, weights: Weights, rates: Rates, limit = 50): Match[] {
  const total = weights.academic + weights.budget + weights.ranking + weights.intake || 1;
  const results: Match[] = [];
  const patterns = titlePatterns(input.titleQuery, input.subjects);
  const mustContain = titleWordPatterns(input.titleWords ?? []).map((pattern) => new RegExp(pattern, "i"));
  for (const course of courses) {
    if (input.countries.length > 0 && !input.countries.includes(course.country)) continue;
    if (course.level !== input.level) continue;
    if (input.subjects.length > 0 && (course.subject === null || !input.subjects.includes(course.subject))) continue;
    if (!mustContain.every((pattern) => pattern.test(course.name))) continue;
    const fee = course.tuitionMinor !== null && course.currency !== null ? toPkr(course.tuitionMinor, course.currency, rates) : null;
    const budgetMax = input.budget ? toPkr(input.budget.maxMinor, input.budget.currency, rates) : null;
    if (budgetMax !== null && fee !== null && fee > budgetMax) continue;
    if (input.ielts !== null && course.minIelts !== null && input.ielts < course.minIelts) continue;

    const reasons: string[] = [];
    let fit: Fit = "unknown";
    let academic = 0.5;
    if (input.percent !== null && course.minPercent !== null) {
      const margin = input.percent - course.minPercent;
      academic = Math.max(0, Math.min(1, 0.5 + margin / 40));
      if (margin >= 10) {
        fit = "safe";
        reasons.push("Your grades are well above the stated requirement.");
      } else if (margin >= 0) {
        fit = "target";
        reasons.push("Your grades meet the stated requirement.");
      } else {
        fit = "reach";
        reasons.push("Your grades are a little below the stated requirement.");
      }
    } else reasons.push(NO_GRADE_REASON);
    const budget = budgetMax === null || fee === null ? 0.5 : budgetMax === 0 ? 1 : Math.max(0, Math.min(1, 1 - fee / budgetMax + 0.5));
    // No reason when the fee is unknown: the card already says "Fee not listed yet" (QA, 17 Dec).
    if (budgetMax !== null && fee !== null) reasons.push(course.tuitionMinor === 0 ? "This course has no tuition fee." : "The yearly tuition fits your budget.");
    const ranking = course.bestRank ? Math.max(0, 1 - Math.log10(course.bestRank) / 3) : 0.3;
    const intake = input.intakeMonth === null ? 0.5 : course.intakes.includes(input.intakeMonth) ? 1 : 0;
    if (input.intakeMonth !== null) reasons.push(intake ? "It has an intake when you want to start." : "It doesn't list an intake in your chosen month.");
    const score = (academic * weights.academic + budget * weights.budget + ranking * weights.ranking + intake * weights.intake) / total;
    results.push({ id: course.id, score: Math.round(score * 10_000) / 10_000, fit, reasons, titleTier: titleTier(course.name, patterns) });
  }
  return results.sort((a, b) => b.titleTier - a.titleTier || b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, limit);
}
