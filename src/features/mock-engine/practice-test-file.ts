import { z } from "zod";

/**
 * The file an Admin uploads for a beta practice test (IELTS Academic: Reading,
 * Writing and Speaking; no Listening). Every rule a student's test depends on is
 * checked here, so a broken file is refused with a list of what to fix.
 */

export const READING_MARKS = 40;

const text = (max: number) => z.string().trim().min(1, "is empty").max(max, `is longer than ${max} characters`);
/** Paragraphs are stored with blank lines between them, so they can't contain one. */
const paragraph = text(6000).transform((value) => value.replace(/\n\s*\n/g, "\n"));
const cell = z.union([z.string().trim().max(200), z.number()]).transform(String);

const question = z.strictObject({
  /** 1, or "14-20" when one question covers several numbers. */
  number: z.union([z.number().int(), z.string().trim().regex(/^\d+(\s*[-–]\s*\d+)?$/, "isn't a question number")]),
  passage: z.number().int().min(1),
  type: z.enum(["true_false_not_given", "gap_fill", "matching", "single_choice"]),
  stem: text(2000),
  options: z.array(text(200)).max(12),
  prompts: z.array(text(200)).max(12),
  answer: z.array(text(200)).min(1, "is missing").max(12),
  marks: z.number().int().min(1).max(12),
  explanation: text(3000),
});

const task = z.strictObject({
  rubric: z.enum(["ielts_task1", "ielts_task2"]),
  minWords: z.number().int().min(50).max(1000),
  minutes: z.number().int().min(1).max(60).optional(),
  stem: text(4000),
  data: z.strictObject({ title: text(300), note: z.string().trim().max(300).default(""), columns: z.array(text(100)).min(2).max(8), rows: z.array(z.array(cell)).min(1).max(30) }).optional(),
});

const speakingPart = z.strictObject({
  part: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  topic: text(120),
  questions: z.array(text(500)).min(1).max(8),
  points: z.array(text(200)).max(6).default([]),
});

const range = (value: number | string): [number, number] => {
  const [first = 0, last] = String(value).split(/[-–]/).map(Number);
  return [first, last ?? first];
};
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((value, index) => value === b[index]);

export const practiceTestSchema = z
  .strictObject({
    formKey: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,50}$/, "can only use letters, numbers and dashes"),
    exam: z.literal("IELTS"),
    title: text(150).regex(/\btest \d{1,3}$/i, 'must end with its number, like "practice test 1"'),
    status: z.string().max(300).optional(),
    origin: z.string().max(300).optional(),
    listening: z.string().max(300).optional(),
    reading: z.strictObject({
      minutes: z.literal(60, "must be 60"),
      passages: z.array(z.strictObject({ title: text(200), paragraphs: z.array(paragraph).min(1).max(20) })).min(1).max(3),
      questions: z.array(question).min(1).max(READING_MARKS),
    }),
    writing: z.strictObject({ minutes: z.literal(60, "must be 60"), tasks: z.array(task).length(2, "must have Task 1 and Task 2") }),
    speaking: z.array(speakingPart).min(3).max(6),
  })
  .superRefine((file, ctx) => {
    const fail = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    let next = 1;
    let passage = 1;
    file.reading.questions.forEach((item, index) => {
      const at = (field: string, message: string) => fail(["reading", "questions", index, field], message);
      const [first, last] = range(item.number);
      if (first !== next || last < first) at("number", `should start at ${next}, so the questions run from 1 to ${READING_MARKS} in order`);
      next = Math.max(first, last) + 1;
      if (item.passage < passage || item.passage > file.reading.passages.length) at("passage", "doesn't match a passage, or is out of order");
      passage = Math.max(passage, item.passage);
      const covered = last - first + 1;
      if (item.marks !== covered) at("marks", `should be ${covered}, one for each number`);
      if (new Set(item.options).size !== item.options.length) at("options", "has the same choice twice");
      if (item.type === "matching") {
        if (item.prompts.length !== covered || new Set(item.prompts).size !== covered) at("prompts", `should have ${covered} different prompts`);
        if (item.answer.length !== covered) at("answer", `should have ${covered} answers`);
        if (item.options.length < 2) at("options", "needs at least two choices");
        if (item.answer.some((answer) => !item.options.includes(answer))) at("answer", "isn't one of the choices");
        return;
      }
      if (covered !== 1) at("number", "can only cover several numbers in a matching question");
      if (item.prompts.length > 0) at("prompts", "is only for matching questions");
      if (item.type === "gap_fill") {
        if (item.options.length > 0) at("options", "isn't used in a gap-fill question");
        return;
      }
      if (item.type === "true_false_not_given" && !same(item.options, ["TRUE", "FALSE", "NOT GIVEN"]) && !same(item.options, ["YES", "NO", "NOT GIVEN"])) at("options", "should be TRUE, FALSE, NOT GIVEN or YES, NO, NOT GIVEN");
      if (item.type === "single_choice" && item.options.length < 3) at("options", "needs at least three choices");
      if (item.answer.length !== 1 || !item.options.includes(item.answer[0] ?? "")) at("answer", "should be one of the choices");
    });
    if (next !== READING_MARKS + 1) fail(["reading", "questions"], `should run from 1 to ${READING_MARKS}, but end at ${next - 1}`);
    file.reading.passages.forEach((_, index) => {
      if (!file.reading.questions.some((item) => item.passage === index + 1)) fail(["reading", "passages", index], "has no questions");
    });
    const [task1, task2] = file.writing.tasks;
    if (task1?.rubric !== "ielts_task1" || task2?.rubric !== "ielts_task2") fail(["writing", "tasks"], "should be Task 1, then Task 2");
    if (task1 && !task1.data) fail(["writing", "tasks", 0, "data"], "is missing");
    file.writing.tasks.forEach((item, index) => {
      if (item.data?.rows.some((row) => row.length !== item.data?.columns.length)) fail(["writing", "tasks", index, "data", "rows"], "has a row that doesn't match the columns");
    });
    for (const part of [1, 2, 3] as const) {
      const items = file.speaking.filter((item) => item.part === part);
      const questions = items.reduce((sum, item) => sum + item.questions.length, 0);
      if (items.length === 0) fail(["speaking"], `has no Part ${part}`);
      if (questions > 9) fail(["speaking"], `has more than 9 questions in Part ${part}`);
    }
    if (file.speaking.some((item, index) => index > 0 && item.part < (file.speaking[index - 1]?.part ?? 1))) fail(["speaking"], "should be in order: Part 1, 2, then 3");
    const cards = file.speaking.filter((item) => item.part === 2);
    if (cards.length !== 1 || cards[0]?.questions.length !== 1 || (cards[0]?.points.length ?? 0) < 2) fail(["speaking"], "needs one Part 2 cue card with one task and at least two points");
  });

export type PracticeTestFile = z.output<typeof practiceTestSchema>;

/** "reading.questions[13].answer isn't one of the choices" in words an Admin can use. Never quotes the file's content. */
function describe(issue: { path: PropertyKey[]; message: string }, raw: unknown): string {
  const [section, list, index, ...rest] = issue.path;
  if (section === "reading" && list === "questions" && typeof index === "number") {
    const questions = (raw as { reading?: { questions?: { number?: unknown }[] } }).reading?.questions;
    const number = questions?.[index]?.number;
    const label = typeof number === "number" || (typeof number === "string" && /^[\d\s–-]{1,9}$/.test(number)) ? String(number) : `in place ${index + 1}`;
    return `Reading question ${label}: ${rest.join(" ")} ${issue.message}`.replace(/\s+/g, " ");
  }
  const where = issue.path.map((part) => (typeof part === "number" ? part + 1 : String(part))).join(" ");
  return `${where ? `${where.charAt(0).toUpperCase()}${where.slice(1)}` : "The file"} ${issue.message}`;
}

export type ParsedPracticeTest = { ok: true; test: PracticeTestFile } | { ok: false; problems: string[] };

export function parsePracticeTest(json: string): ParsedPracticeTest {
  let raw: unknown;
  try {
    raw = JSON.parse(json.replace(/^\uFEFF/, ""));
  } catch {
    return { ok: false, problems: ["This isn't a valid JSON file."] };
  }
  const parsed = practiceTestSchema.safeParse(raw);
  if (parsed.success) return { ok: true, test: parsed.data };
  return { ok: false, problems: parsed.error.issues.slice(0, 20).map((issue) => describe(issue, raw)) };
}

/** What students see. Never "full mock": there is no Listening, and it hasn't been checked. */
export function studentTitle(title: string): string {
  return `IELTS practice test ${/(\d+)$/.exec(title)?.[1] ?? ""}: Reading, Writing and Speaking`;
}

export type Numbered<T> = T & { number: number; count: number };

/** Exam numbering: a matching question takes one number for each of its prompts (14 to 20). */
export function numberQuestions<T extends { type: string; prompts: string[] }>(questions: readonly T[]): Numbered<T>[] {
  let next = 1;
  return questions.map((item) => {
    const count = item.type === "matching" ? Math.max(1, item.prompts.length) : 1;
    const numbered = { ...item, number: next, count };
    next += count;
    return numbered;
  });
}
