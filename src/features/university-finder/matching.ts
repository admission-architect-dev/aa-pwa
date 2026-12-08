import type { FeeCurrency } from "./constants/university.constants";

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
  universityName: string;
  country: string;
  level: "bachelors" | "masters" | "phd";
  subject: SubjectKey;
  tuitionMinor: number;
  currency: FeeCurrency;
  intakes: number[];
  minIelts: number | null;
  /** Academic requirement as a percentage (0–100); null = none stated. */
  minPercent: number | null;
  /** Best (lowest) published rank, or null. */
  bestRank: number | null;
};

export type MatchInput = {
  countries: string[];
  level: "bachelors" | "masters" | "phd";
  subjects: SubjectKey[];
  /** Student grade as a percentage (CGPA scaled), or null. */
  percent: number | null;
  budget: { minMinor: number; maxMinor: number; currency: FeeCurrency } | null;
  ielts: number | null;
  intakeMonth: number | null;
};

export type Weights = { academic: number; budget: number; ranking: number; intake: number };
/** PKR for one unit of each currency (PKR itself is 1). */
export type Rates = Record<FeeCurrency, number>;
/** "unknown" when grades can't be compared (QA #39): never a guessed "target". */
export type Fit = "reach" | "target" | "safe" | "unknown";
export type Match = { id: string; score: number; fit: Fit; reasons: string[] };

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
  for (const course of courses) {
    if (input.countries.length > 0 && !input.countries.includes(course.country)) continue;
    if (course.level !== input.level) continue;
    if (input.subjects.length > 0 && !input.subjects.includes(course.subject)) continue;
    const fee = toPkr(course.tuitionMinor, course.currency, rates);
    const budgetMax = input.budget ? toPkr(input.budget.maxMinor, input.budget.currency, rates) : null;
    if (budgetMax !== null && fee > budgetMax) continue;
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
    const budget = budgetMax ? Math.max(0, Math.min(1, 1 - fee / budgetMax + 0.5)) : 0.5;
    if (budgetMax) reasons.push("The yearly tuition fits your budget.");
    const ranking = course.bestRank ? Math.max(0, 1 - Math.log10(course.bestRank) / 3) : 0.3;
    const intake = input.intakeMonth === null ? 0.5 : course.intakes.includes(input.intakeMonth) ? 1 : 0;
    if (input.intakeMonth !== null) reasons.push(intake ? "It has an intake when you want to start." : "It doesn't list an intake in your chosen month.");
    const score = (academic * weights.academic + budget * weights.budget + ranking * weights.ranking + intake * weights.intake) / total;
    results.push({ id: course.id, score: Math.round(score * 10_000) / 10_000, fit, reasons });
  }
  return results.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, limit);
}
