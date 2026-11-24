import { roundIelts } from "./scoring";

/**
 * MOCK-07 essay rubrics. Each criterion has an allowed range; the AI's JSON
 * must stay inside it or it's rejected. `combine` turns criterion scores into
 * the essay's score; `weight` is its share of the section score.
 * The wording follows the public descriptions of each exam's marking; the
 * results are always labelled estimates (SRD product rules).
 */
export type Criterion = { name: string; min: number; max: number; step: number; guidance: string };

export type Rubric = {
  label: string;
  criteria: Criterion[];
  minWords: number;
  /** Under-length penalty: points taken from this criterion (not below its minimum). */
  penalty: { criterion: string; amount: number } | null;
  weight: number;
  combine: (scores: number[]) => number;
  /** "ielts" rounds section averages to half bands. */
  sectionRounding: "ielts" | "half" | "none";
};

const ieltsCriteria = (first: string): Criterion[] => [
  { name: first, min: 0, max: 9, step: 1, guidance: "How fully and relevantly the task is answered, with a clear position and well-supported ideas." },
  { name: "Coherence and Cohesion", min: 0, max: 9, step: 1, guidance: "Logical organisation, paragraphing and linking." },
  { name: "Lexical Resource", min: 0, max: 9, step: 1, guidance: "Range, precision and accuracy of vocabulary." },
  { name: "Grammatical Range and Accuracy", min: 0, max: 9, step: 1, guidance: "Range of structures and freedom from error." },
];

const average = (scores: number[]) => (scores.length === 0 ? 0 : scores.reduce((sum, score) => sum + score, 0) / scores.length);

export const RUBRICS: Record<string, Rubric> = {
  ielts_task1: {
    label: "IELTS Academic Writing Task 1",
    criteria: ieltsCriteria("Task Achievement"),
    minWords: 150,
    penalty: { criterion: "Task Achievement", amount: 1 },
    weight: 1,
    combine: (scores) => roundIelts(average(scores)),
    sectionRounding: "ielts",
  },
  ielts_task2: {
    label: "IELTS Writing Task 2",
    criteria: ieltsCriteria("Task Response"),
    minWords: 250,
    penalty: { criterion: "Task Response", amount: 1 },
    weight: 2,
    combine: (scores) => roundIelts(average(scores)),
    sectionRounding: "ielts",
  },
  gre_issue: {
    label: "GRE Analyze an Issue",
    criteria: [{ name: "Overall", min: 0, max: 6, step: 0.5, guidance: "Insightful position, compelling reasons and examples, organisation and control of language." }],
    minWords: 250,
    penalty: null,
    weight: 1,
    combine: (scores) => scores[0] ?? 0,
    sectionRounding: "half",
  },
  lnat_essay: {
    label: "LNAT Essay (practice feedback)",
    criteria: [
      { name: "Argument", min: 1, max: 5, step: 1, guidance: "A clear, reasoned position that deals with counter-arguments." },
      { name: "Structure", min: 1, max: 5, step: 1, guidance: "Logical order and a conclusion that follows." },
      { name: "Clarity", min: 1, max: 5, step: 1, guidance: "Concise, precise English." },
    ],
    minWords: 500,
    penalty: null,
    weight: 1,
    combine: (scores) => Math.round(average(scores) * 10) / 10,
    sectionRounding: "none",
  },
};

export type RubricKey = keyof typeof RUBRICS;

/** Applies the under-length penalty and combines criteria into the essay score. */
export function essayScore(rubric: Rubric, criteria: { name: string; score: number }[], words: number): { criteria: { name: string; score: number }[]; score: number } {
  const adjusted = criteria.map((criterion) => {
    if (rubric.penalty && words < rubric.minWords && criterion.name === rubric.penalty.criterion) {
      const range = rubric.criteria.find((item) => item.name === criterion.name);
      return { ...criterion, score: Math.max(range?.min ?? 0, criterion.score - rubric.penalty.amount) };
    }
    return criterion;
  });
  return { criteria: adjusted, score: rubric.combine(adjusted.map((criterion) => criterion.score)) };
}

/** A section made of essays: weighted average, rounded the exam's way. */
export function essaySectionScore(parts: { rubric: Rubric; score: number }[]): number | null {
  if (parts.length === 0) return null;
  const totalWeight = parts.reduce((sum, part) => sum + part.rubric.weight, 0);
  const value = parts.reduce((sum, part) => sum + part.score * part.rubric.weight, 0) / totalWeight;
  const rounding = parts[0]?.rubric.sectionRounding ?? "none";
  if (rounding === "ielts") return roundIelts(value);
  if (rounding === "half") return Math.round(value * 2) / 2;
  return Math.round(value * 10) / 10;
}
