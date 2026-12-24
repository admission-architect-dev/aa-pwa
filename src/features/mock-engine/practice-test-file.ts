import { z } from "zod";

import { EXAMS, type ExamKey } from "./constants/engine.constants";

/**
 * The file an Admin uploads for a practice test. IELTS Academic has its own shape
 * (Listening is optional); SAT, GRE, GMAT, UCAT and LNAT share another. Every rule a
 * student's test depends on is checked here, so a broken file is refused with a list
 * of what to fix. Both shapes come out as the same `BuiltTest`.
 */

export const READING_MARKS = 40;
const LISTENING_PARTS = [1, 2, 3, 4] as const;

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


const PAUSE = "PAUSE";

const listeningItem = z.strictObject({
  n: z.number().int(),
  type: z.enum(["gap", "single", "match"]),
  label: text(500).optional(),
  stem: text(2000).optional(),
  options: z.array(text(300)).max(12).optional(),
  answer: z.union([text(300), z.array(text(300)).min(1, "is missing").max(20)]),
  why: text(3000),
});

const listeningSchema = z.strictObject({
  minutes: z.literal(30, "must be 30"),
  recordings: z
    .array(
      z.strictObject({
        part: z.number().int(),
        title: text(200),
        voices: z.unknown().optional(),
        intro: text(1000),
        /** [speaker, words], or ["PAUSE", seconds]. */
        lines: z.array(z.tuple([text(60), z.union([text(3000), z.number().positive().max(120)])])).min(1).max(200),
        audioFile: text(120).regex(/^[\w.-]+\.mp3$/i, "should be an .mp3 file name"),
      }),
    )
    .length(4, "should have four parts"),
  groups: z
    .array(z.strictObject({ part: z.number().int(), first: z.number().int(), last: z.number().int(), head: text(2000), options: z.array(text(300)).min(2).max(12).optional(), items: z.array(listeningItem).min(1).max(40) }))
    .min(4)
    .max(20),
});

/** Listening: 1 to 40 in order, ten in each part, and every answer possible. */
function checkListening(listening: z.output<typeof listeningSchema>, fail: (path: (string | number)[], message: string) => void) {
  LISTENING_PARTS.forEach((part, index) => {
    if (listening.recordings[index] && listening.recordings[index].part !== part) fail(["listening", "recordings", index, "part"], `should be ${part}`);
  });
  if (new Set(listening.recordings.map((recording) => recording.audioFile.toLowerCase())).size !== listening.recordings.length) fail(["listening", "recordings"], "uses the same audioFile twice");
  let next = 1;
  listening.groups.forEach((group, groupIndex) => {
    const groupFail = (field: string, message: string) => fail(["listening", "groups", groupIndex, field], message);
    if (group.first !== group.items[0]?.n || group.last !== group.items.at(-1)?.n) groupFail("first", "and last don't match its questions");
    group.items.forEach((item, index) => {
      const at = (field: string, message: string) => fail(["listening", "groups", groupIndex, "items", index, field], message);
      if (item.n !== next) at("n", `should be ${next}, so the questions run from 1 to 40 in order`);
      next = item.n + 1;
      if (Math.ceil(item.n / 10) !== group.part) at("n", `isn't in Part ${group.part}`);
      if (item.type === "single" ? !item.stem : !item.label) at(item.type === "single" ? "stem" : "label", "is missing");
      if (item.type === "gap") {
        if (item.options) at("options", "isn't used in a gap question");
        return;
      }
      const options = item.type === "single" ? item.options : group.options;
      if (!options || options.length < 3) at("options", "needs at least three choices");
      else {
        if (new Set(options).size !== options.length) at("options", "has the same choice twice");
        if (typeof item.answer !== "string" || !options.includes(item.answer)) at("answer", "isn't one of the choices");
      }
    });
  });
  if (next !== 41) fail(["listening", "groups"], `should run from 1 to 40, but end at ${next - 1}`);
}

const ieltsSchema = z
  .strictObject({
    formKey: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,50}$/, "can only use letters, numbers and dashes"),
    exam: z.literal("IELTS"),
    title: text(150).regex(/\btest \d{1,3}$/i, 'must end with its number, like "practice test 1"'),
    status: z.string().max(300).optional(),
    origin: z.string().max(300).optional(),
    listening: listeningSchema.optional(),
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
    if (file.listening) checkListening(file.listening, fail);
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

// ─── SAT, GRE, GMAT, UCAT and LNAT ─────────────────────────────────────────

const dataTable = z.strictObject({ title: text(300), columns: z.array(z.string().trim().max(100)).min(2).max(8), rows: z.array(z.array(cell)).min(1).max(30) });
const barChart = z.strictObject({ title: text(300), labels: z.array(text(60)).min(2).max(12), values: z.array(z.number().min(0)).min(2).max(12) });

const examQuestion = z.strictObject({
  n: z.number().int(),
  section: text(60),
  type: z.enum(["single", "multi", "blanks", "number"]),
  stem: text(3000),
  options: z.array(text(500)).max(12).optional(),
  answer: z.union([text(500), z.number(), z.array(text(500)).min(1, "is missing").max(12)]).optional(),
  rows: z.array(z.strictObject({ label: text(500), options: z.array(text(300)).min(2, "needs at least two choices").max(12), answer: text(300) })).min(2).max(12).optional(),
  why: text(3000),
  skill: text(80),
  stim: text(8000).optional(),
  table: dataTable.optional(),
  chart: barChart.optional(),
});

/** Some sections are 8.5 or 4.5 minutes long. */
const minutes = z.number().min(1).max(120).multipleOf(0.5, "should be in whole or half minutes");

const ESSAY_RUBRICS: Partial<Record<ExamKey, string>> = { GRE: "gre_issue", LNAT: "lnat_essay" };
const sectionKeyOf = (exam: ExamKey, title: string): string | null => Object.entries(EXAMS[exam].sections).find(([, label]) => label === title)?.[0] ?? null;

const examSchema = z
  .strictObject({
    formKey: ieltsSchema.shape.formKey,
    exam: z.enum(["SAT", "GRE", "GMAT", "UCAT", "LNAT"]),
    title: ieltsSchema.shape.title,
    status: z.string().max(300).optional(),
    origin: z.string().max(300).optional(),
    sections: z.array(z.strictObject({ name: text(60), minutes, questions: z.number().int().min(1).max(100) })).min(1).max(6),
    questions: z.array(examQuestion).min(1).max(200),
    // `choose` is how many titles the student picks one from.
    essays: z.array(z.strictObject({ title: text(60), minutes, choose: z.number().int(), prompts: z.array(text(4000)).min(1).max(6) }).refine((essay) => essay.choose === essay.prompts.length, { path: ["choose"], message: "must be the number of titles" })).max(1),
  })
  .superRefine((file, ctx) => {
    const fail = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    const names = [...file.sections.map((section) => section.name), ...file.essays.map((essay) => essay.title)];
    names.forEach((name, index) => {
      const path = index < file.sections.length ? ["sections", index, "name"] : ["essays", index - file.sections.length, "title"];
      if (!sectionKeyOf(file.exam, name)) fail(path, `isn't a part of the ${file.exam}`);
      if (names.indexOf(name) !== index) fail(path, "is used twice");
    });
    if (file.essays.length > 0 && !ESSAY_RUBRICS[file.exam]) fail(["essays"], `aren't part of the ${file.exam}`);
    file.essays.forEach((essay, index) => {
      if (new Set(essay.prompts).size !== essay.prompts.length) fail(["essays", index, "prompts"], "has the same title twice");
    });
    file.sections.forEach((section, index) => {
      const count = file.questions.filter((item) => item.section === section.name).length;
      if (count !== section.questions) fail(["sections", index, "questions"], `says ${section.questions}, but the file has ${count}`);
    });
    let place = 0;
    file.questions.forEach((item, index) => {
      const at = (field: string, message: string) => fail(["questions", index, field], message);
      if (item.n !== index + 1) at("n", `should be ${index + 1}, so the questions are in order`);
      const section = file.sections.findIndex((candidate) => candidate.name === item.section);
      if (section < 0) at("section", "isn't in the list of sections");
      else if (section < place) at("section", "is out of order");
      place = Math.max(place, section);
      const options = item.options ?? [];
      if (new Set(options).size !== options.length) at("options", "has the same choice twice");
      if (item.type === "blanks") {
        if (!item.rows) at("rows", "are missing");
        if (item.options || item.answer !== undefined) at("options", "and answer belong in the rows");
        item.rows?.forEach((row, position) => {
          if (new Set(row.options).size !== row.options.length) at("rows", `row ${position + 1} has the same choice twice`);
          if (!row.options.includes(row.answer)) at("rows", `row ${position + 1} has an answer that isn't one of the choices`);
        });
        if (item.rows && new Set(item.rows.map((row) => row.label)).size !== item.rows.length) at("rows", "has the same label twice");
      } else if (item.rows) at("rows", "are only for blanks questions");
      if (item.type === "number") {
        if (item.options) at("options", "aren't used in a number question");
        if (typeof item.answer !== "number") at("answer", "should be a number");
      }
      if (item.type === "single") {
        if (options.length < 2) at("options", "needs at least two choices");
        if (typeof item.answer !== "string" || !options.includes(item.answer)) at("answer", "should be one of the choices");
        if (sectionKeyOf(file.exam, item.section) === "situational_judgement" && options.length !== 4) at("options", "should have the four steps of the scale");
      }
      if (item.type === "multi") {
        if (options.length < 3) at("options", "needs at least three choices");
        if (!Array.isArray(item.answer) || new Set(item.answer).size !== item.answer.length || item.answer.some((answer) => !options.includes(answer))) at("answer", "should be a list of different choices");
      }
      if (item.table?.rows.some((row) => row.length !== item.table?.columns.length)) at("table", "has a row that doesn't match the columns");
      if (item.chart && (item.chart.labels.length !== item.chart.values.length || Math.max(...item.chart.values) <= 0)) at("chart", "needs one value for each label");
    });
  });

// ─── One shape for both ────────────────────────────────────────────────────

export type BuiltTable = { note: string; columns: string[]; rows: string[][] };
export type BuiltChart = { title: string; labels: string[]; values: number[] };
/** `seconds`: silence in the recording. */
export type ScriptLine = { speaker: string; text: string; seconds: number | null };

export type BuiltStimulus = {
  title: string;
  kind: "passage" | "audio" | "data";
  text: string;
  table: BuiltTable | null;
  chart: BuiltChart | null;
  /** Listening: the MP3 this part needs, what the student reads first, and the script (never sent before the test is submitted). */
  audioName: string | null;
  intro: string;
  script: ScriptLine[];
};

export type BuiltQuestion = {
  type: "true_false_not_given" | "gap_fill" | "matching" | "single_choice" | "multiple_choice" | "numeric" | "blanks" | "essay";
  stem: string;
  /** Instructions shown once, above the first question of a group. */
  heading: string;
  options: string[];
  prompts: string[];
  /** Blanks: each row's own choices (`prompts` has the labels). */
  rowOptions: string[][];
  answer: string[];
  /** UCAT Situational Judgement: half a mark next to the right answer, on the same side of the scale. */
  halfForNeighbour: boolean;
  marks: number;
  explanation: string;
  skill: string | null;
  /** Position in `stimuli`. */
  stimulus: number | null;
  minWords: number | null;
  rubric: string | null;
};

export type BuiltSection = { key: string; title: string; minutes: number; questions: BuiltQuestion[] };
export type BuiltSpeakingPart = z.output<typeof speakingPart>;
export type BuiltTest = { formKey: string; exam: ExamKey; title: string; number: number; sections: BuiltSection[]; stimuli: BuiltStimulus[]; speaking: BuiltSpeakingPart[] };

const QUESTION: BuiltQuestion = { type: "single_choice", stem: "", heading: "", options: [], prompts: [], rowOptions: [], answer: [], halfForNeighbour: false, marks: 1, explanation: "", skill: null, stimulus: null, minWords: null, rubric: null };
const STIMULUS: BuiltStimulus = { title: "", kind: "passage", text: "", table: null, chart: null, audioName: null, intro: "", script: [] };

/** The IELTS file has no skill on its questions, so it comes from the part or the question type (owner, 24 Dec 2026). */
const LISTENING_SKILLS = ["Listening: everyday conversation", "Listening: one speaker", "Listening: discussion", "Listening: lecture"];
const READING_SKILLS = { true_false_not_given: "Reading: True, False, Not given", gap_fill: "Reading: finding exact words", matching: "Reading: matching headings", single_choice: "Reading: multiple choice" } as const;

const testNumber = (title: string) => Number(/(\d+)$/.exec(title)?.[1] ?? 0);

/** What students see. Never "full mock": these are practice only. */
export function studentTitle(exam: ExamKey, title: string, listening = false): string {
  const name = `${exam} practice test ${testNumber(title)}`;
  return exam === "IELTS" ? `${name}: ${listening ? "Listening, Reading" : "Reading"}, Writing and Speaking` : name;
}

function buildIelts(file: z.output<typeof ieltsSchema>): BuiltTest {
  const stimuli: BuiltStimulus[] = [];
  const add = (stimulus: Partial<BuiltStimulus>) => stimuli.push({ ...STIMULUS, ...stimulus }) - 1;
  const sections: BuiltSection[] = [];
  const { listening } = file;
  if (listening) {
    const recordings = listening.recordings.map((recording) =>
      add({
        title: `Part ${recording.part}: ${recording.title}`,
        kind: "audio",
        audioName: recording.audioFile.toLowerCase(),
        intro: recording.intro,
        script: recording.lines.map(([speaker, line]) => (typeof line === "number" ? { speaker: PAUSE, text: "", seconds: line } : { speaker, text: line, seconds: null })),
      }),
    );
    sections.push({
      key: "listening",
      title: "Listening",
      minutes: listening.minutes,
      questions: listening.groups.flatMap((group) =>
        group.items.map((item, index): BuiltQuestion => ({
          ...QUESTION,
          type: item.type === "gap" ? "gap_fill" : item.type === "match" ? "matching" : "single_choice",
          heading: index === 0 ? group.head : "",
          stem: item.stem ?? item.label ?? "",
          options: (item.type === "match" ? group.options : item.options) ?? [],
          prompts: item.type === "match" ? [item.label ?? ""] : [],
          answer: Array.isArray(item.answer) ? item.answer : [item.answer],
          explanation: item.why,
          skill: LISTENING_SKILLS[group.part - 1] ?? null,
          stimulus: recordings[group.part - 1] ?? null,
        })),
      ),
    });
  }
  const passages = file.reading.passages.map((passage) => add({ title: passage.title, text: passage.paragraphs.join("\n\n") }));
  sections.push({
    key: "reading",
    title: "Reading",
    minutes: file.reading.minutes,
    questions: file.reading.questions.map((item) => ({ ...QUESTION, type: item.type, stem: item.stem, options: item.options, prompts: item.prompts, answer: item.answer, marks: item.marks, explanation: item.explanation, skill: READING_SKILLS[item.type], stimulus: passages[item.passage - 1] ?? null })),
  });
  sections.push({
    key: "writing",
    title: "Writing",
    minutes: file.writing.minutes,
    questions: file.writing.tasks.map((item) => ({
      ...QUESTION,
      type: "essay",
      stem: item.stem,
      minWords: item.minWords,
      rubric: item.rubric,
      stimulus: item.data ? add({ title: item.data.title, kind: "data", table: { note: item.data.note, columns: item.data.columns, rows: item.data.rows } }) : null,
    })),
  });
  return { formKey: file.formKey, exam: "IELTS", title: studentTitle("IELTS", file.title, Boolean(listening)), number: testNumber(file.title), sections, stimuli, speaking: file.speaking };
}

const EXAM_TYPES = { single: "single_choice", multi: "multiple_choice", number: "numeric", blanks: "blanks" } as const;

function buildExam(file: z.output<typeof examSchema>): BuiltTest {
  const stimuli: BuiltStimulus[] = [];
  const seen = new Map<string, number>();
  /** Questions on the same text or data share it. */
  const stimulusFor = ({ stim, table, chart }: z.output<typeof examQuestion>): number | null => {
    if (!stim && !table && !chart) return null;
    const id = JSON.stringify([stim, table, chart]);
    const known = seen.get(id);
    if (known !== undefined) return known;
    const position = stimuli.push({ ...STIMULUS, title: table?.title ?? "", kind: table || chart ? "data" : "passage", text: stim ?? "", table: table ? { note: "", columns: table.columns, rows: table.rows } : null, chart: chart ?? null }) - 1;
    seen.set(id, position);
    return position;
  };
  const sections = file.sections.map((section): BuiltSection => {
    const key = sectionKeyOf(file.exam, section.name) ?? "";
    return {
      key,
      title: section.name,
      minutes: section.minutes,
      questions: file.questions
        .filter((item) => item.section === section.name)
        .map((item) => ({
          ...QUESTION,
          type: EXAM_TYPES[item.type],
          stem: item.stem,
          options: item.options ?? [],
          prompts: item.rows?.map((row) => row.label) ?? [],
          rowOptions: item.rows?.map((row) => row.options) ?? [],
          answer: item.rows ? item.rows.map((row) => row.answer) : (Array.isArray(item.answer) ? item.answer : [item.answer ?? ""]).map(String),
          halfForNeighbour: key === "situational_judgement" && item.type === "single",
          explanation: item.why,
          skill: item.skill,
          stimulus: stimulusFor(item),
        })),
    };
  });
  const rubric = ESSAY_RUBRICS[file.exam];
  for (const essay of file.essays) {
    const choice = essay.prompts.length > 1;
    sections.push({
      key: sectionKeyOf(file.exam, essay.title) ?? "",
      title: essay.title,
      minutes: essay.minutes,
      questions: [{ ...QUESTION, type: "essay", stem: choice ? "Choose one question and write your essay." : (essay.prompts[0] ?? ""), options: choice ? essay.prompts : [], rubric: rubric ?? null }],
    });
  }
  return { formKey: file.formKey, exam: file.exam, title: studentTitle(file.exam, file.title), number: testNumber(file.title), sections, stimuli, speaking: [] };
}

/** "reading.questions[13].answer isn't one of the choices" in words an Admin can use. Never quotes the file's content. */
function describe(issue: { path: PropertyKey[]; message: string }, raw: unknown): string {
  const keys = issue.path;
  const lists = [
    { name: "Reading question", path: ["reading", "questions", "*"], number: "number" },
    { name: "Listening question", path: ["listening", "groups", "*", "items", "*"], number: "n" },
    { name: "Question", path: ["questions", "*"], number: "n" },
  ];
  const list = lists.find((candidate) => candidate.path.every((key, index) => (key === "*" ? typeof keys[index] === "number" : keys[index] === key)));
  if (list) {
    const item = keys.slice(0, list.path.length).reduce<unknown>((value, key) => (value as Record<PropertyKey, unknown> | undefined)?.[key], raw) as Record<string, unknown> | undefined;
    const number = item?.[list.number];
    const last = keys[list.path.length - 1] as number;
    const label = typeof number === "number" || (typeof number === "string" && /^[\d\s–-]{1,9}$/.test(number)) ? String(number) : `in place ${last + 1}`;
    const rest = keys.slice(list.path.length).map((part) => (typeof part === "number" ? part + 1 : String(part)));
    return `${list.name} ${label}: ${rest.join(" ")} ${issue.message}`.replace(/\s+/g, " ");
  }
  const where = keys.map((part) => (typeof part === "number" ? part + 1 : String(part))).join(" ");
  return `${where ? `${where.charAt(0).toUpperCase()}${where.slice(1)}` : "The file"} ${issue.message}`;
}

export type ParsedPracticeTest = { ok: true; test: BuiltTest } | { ok: false; problems: string[] };

export function parsePracticeTest(json: string): ParsedPracticeTest {
  let raw: unknown;
  try {
    raw = JSON.parse(json.replace(/^\uFEFF/, ""));
  } catch {
    return { ok: false, problems: ["This isn't a valid JSON file."] };
  }
  const file = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? { ...(raw as Record<string, unknown>) } : {};
  // The first IELTS file has a note ("not included") where Listening would be.
  if (typeof file.listening === "string") delete file.listening;
  const refused = (error: z.ZodError): ParsedPracticeTest => ({ ok: false, problems: error.issues.slice(0, 20).map((issue) => describe(issue, file)) });
  if (file.exam === "IELTS") {
    const parsed = ieltsSchema.safeParse(file);
    return parsed.success ? { ok: true, test: buildIelts(parsed.data) } : refused(parsed.error);
  }
  const parsed = examSchema.safeParse(file);
  return parsed.success ? { ok: true, test: buildExam(parsed.data) } : refused(parsed.error);
}

/** The first number in a section. IELTS starts each part at 1; the other tests keep counting. */
export function firstNumber(exam: ExamKey, sections: readonly { questionIds: readonly string[] }[], index: number): number {
  return exam === "IELTS" ? 1 : 1 + sections.slice(0, index).reduce((sum, section) => sum + section.questionIds.length, 0);
}

export type Numbered<T> = T & { number: number; count: number };

/** Exam numbering: a matching question takes one number for each of its prompts (14 to 20). */
export function numberQuestions<T extends { type: string; prompts: string[] }>(questions: readonly T[], first = 1): Numbered<T>[] {
  let next = first;
  return questions.map((item) => {
    const count = item.type === "matching" ? Math.max(1, item.prompts.length) : 1;
    const numbered = { ...item, number: next, count };
    next += count;
    return numbered;
  });
}
