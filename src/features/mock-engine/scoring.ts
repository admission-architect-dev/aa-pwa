import type { QuestionType } from "./constants/engine.constants";

/**
 * MOCK-05: objective scoring. Pure, so the golden answer set tests every rule
 * without a database. Text is case-insensitive and whitespace-normalised;
 * accepted variants are listed per question; numbers have a tolerance; choose-
 * all and matching give partial credit per part.
 */
export type ScorableQuestion = {
  type: QuestionType;
  /** single/TFNG: the right option; multiple: every right option; gap/short: accepted variants; matching and blanks: one answer per prompt, in order; numeric: the value. */
  answer: string[];
  /** Numeric only: allowed difference. */
  tolerance: number;
  /** Marks for a fully correct answer. */
  marks: number;
  /** Multiple choice: true = a mark per right option minus wrong ones (floor 0); false = all or nothing. */
  partialCredit: boolean;
  /** UCAT Situational Judgement: `options` is a four-step scale, and the step next to the right one on the same side gets half. */
  halfForNeighbour?: boolean;
  options?: string[];
};

export type AnswerValue = string | string[];

export function normaliseText(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function asList(value: AnswerValue | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function parseNumber(value: string): number | null {
  const text = value.replace(/[,\s%]/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(text)) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

/** A typed answer: a full stop at the end doesn't matter. */
const typed = (value: string) => normaliseText(value).replace(/\.$/, "");

/** Marks for one answer (0…question.marks). Essays are graded elsewhere (MOCK-07). */
export function scoreQuestion(question: ScorableQuestion, given: AnswerValue | undefined): number {
  switch (question.type) {
    case "single_choice":
    case "true_false_not_given": {
      const [value] = asList(given);
      if (value === undefined) return 0;
      if (question.answer.some((accepted) => normaliseText(accepted) === normaliseText(value))) return question.marks;
      if (!question.halfForNeighbour) return 0;
      const step = (option: string | undefined) => (question.options ?? []).findIndex((candidate) => normaliseText(candidate) === normaliseText(option ?? ""));
      const [chosen, right] = [step(value), step(question.answer[0])];
      return chosen >= 0 && right >= 0 && Math.abs(chosen - right) === 1 && Math.floor(chosen / 2) === Math.floor(right / 2) ? question.marks / 2 : 0;
    }
    case "gap_fill":
    case "short_answer": {
      const [value] = asList(given);
      if (value === undefined || typed(value) === "") return 0;
      return question.answer.some((accepted) => typed(accepted) === typed(value)) ? question.marks : 0;
    }
    case "numeric": {
      const [value] = asList(given);
      const number = value === undefined ? null : parseNumber(value);
      const target = question.answer[0] === undefined ? null : parseNumber(question.answer[0]);
      if (number === null || target === null) return 0;
      return Math.abs(number - target) <= question.tolerance + 1e-9 ? question.marks : 0;
    }
    case "multiple_choice": {
      const chosen = new Set(asList(given).map(normaliseText));
      const right = new Set(question.answer.map(normaliseText));
      if (right.size === 0) return 0;
      const hits = [...chosen].filter((value) => right.has(value)).length;
      const misses = chosen.size - hits;
      if (!question.partialCredit) return hits === right.size && misses === 0 ? question.marks : 0;
      return Math.max(0, ((hits - misses) / right.size) * question.marks);
    }
    case "matching": {
      const values = asList(given);
      if (question.answer.length === 0) return 0;
      const correct = question.answer.filter((accepted, index) => values[index] !== undefined && normaliseText(values[index] ?? "") === normaliseText(accepted)).length;
      return (correct / question.answer.length) * question.marks;
    }
    case "blanks": {
      const values = asList(given);
      const right = question.answer.length > 0 && question.answer.every((accepted, index) => normaliseText(values[index] ?? "") === normaliseText(accepted));
      return right ? question.marks : 0;
    }
    case "essay":
      return 0;
  }
}

/** MOCK-06: raw → reported score with a conversion table (rows sorted by minRaw, highest first wins). */
export type ScaleRow = { minRaw: number; score: number };

export function convertRaw(raw: number, rows: readonly ScaleRow[]): number | null {
  const sorted = [...rows].sort((a, b) => b.minRaw - a.minRaw);
  for (const row of sorted) if (raw >= row.minRaw) return row.score;
  return null;
}

/** IELTS rounding: averages to the nearest half band (.25 → .5, .75 → next whole). */
export function roundIelts(value: number): number {
  const whole = Math.floor(value);
  const fraction = value - whole;
  if (fraction < 0.25) return whole;
  if (fraction < 0.75) return whole + 0.5;
  return whole + 1;
}

/** MOCK-07: server-side word count (anything between spaces with a letter or digit). */
export function wordCount(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}
