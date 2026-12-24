/**
 * A made-up beta practice test for automated tests and screenshots. Every word is
 * invented. Never put text from a real test file here: this repository is public.
 */

const FILLER = "This is made-up text for checking the page. Nothing here is a real exam passage, and none of it is true.";

/** The made-up answer to a gap-fill question, unusual enough to search for in what the browser receives. */
export const fakeAnswer = (number: number) => `zebraword${number}`;
export const fakeExplanation = (number: number | string) => `Made-up explanation ${number}.`;

type FakeQuestion = { number: number | string; passage: number; type: string; stem: string; options: string[]; prompts: string[]; answer: string[]; marks: number; explanation: string };

const plain = (number: number, passage: number, type: string, stem: string, options: string[], answer: string): FakeQuestion => ({ number, passage, type, stem, options, prompts: [], answer: [answer], marks: 1, explanation: fakeExplanation(number) });
const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

export function fakePracticeTest(formKey = "fake-ielts-1") {
  const headings = ["i. Made-up heading one", "ii. Made-up heading two", "iii. Made-up heading three", "iv. Made-up heading four", "v. Made-up heading five", "vi. Made-up heading six", "vii. Made-up heading seven", "viii. Made-up heading eight"];
  const questions: FakeQuestion[] = [
    ...numbers(1, 3).map((n) => plain(n, 1, "true_false_not_given", `Made-up statement ${n}.`, ["TRUE", "FALSE", "NOT GIVEN"], "FALSE")),
    ...numbers(4, 13).map((n) => plain(n, 1, "gap_fill", `Fill the made-up gap with a made-up word.\n\nMade-up note ${n}: the ____ is missing.`, [], fakeAnswer(n))),
    {
      number: "14-20",
      passage: 2,
      type: "matching",
      stem: "Choose a heading for each made-up paragraph.",
      options: headings,
      prompts: ["A", "B", "C", "D", "E", "F", "G"].map((letter) => `Paragraph ${letter}`),
      answer: headings.slice(0, 7).reverse(),
      marks: 7,
      explanation: fakeExplanation("14-20"),
    },
    ...numbers(21, 26).map((n) => plain(n, 2, "gap_fill", `Made-up sentence ${n} needs one ____ word.`, [], fakeAnswer(n))),
    ...numbers(27, 31).map((n) => plain(n, 3, "single_choice", `Made-up choice question ${n}?`, [`First option ${n}`, `Second option ${n}`, `Third option ${n}`, `Fourth option ${n}`], `Third option ${n}`)),
    ...numbers(32, 36).map((n) => plain(n, 3, "true_false_not_given", `Made-up opinion ${n}.`, ["YES", "NO", "NOT GIVEN"], "NO")),
    ...numbers(37, 40).map((n) => plain(n, 3, "gap_fill", `Made-up summary ${n}: a ____ word.`, [], fakeAnswer(n))),
  ];
  return {
    formKey,
    exam: "IELTS",
    title: "Made-up Academic practice test 1",
    status: "made up",
    origin: "made up",
    listening: "not included",
    reading: {
      minutes: 60,
      passages: [
        { title: "The made-up bridge", paragraphs: Array.from({ length: 6 }, () => `${FILLER} ${FILLER} ${FILLER}`) },
        { title: "The made-up garden", paragraphs: ["A", "B", "C", "D", "E", "F", "G"].map((letter) => `${letter}  ${FILLER} ${FILLER}`) },
        { title: "The made-up clock", paragraphs: Array.from({ length: 6 }, () => `${FILLER} ${FILLER}`) },
      ],
      questions,
    },
    writing: {
      minutes: 60,
      tasks: [
        {
          rubric: "ielts_task1",
          minWords: 150,
          minutes: 20,
          stem: "The table shows made-up numbers for a made-up town.\n\nDescribe the main features.\n\nWrite at least 150 words.",
          data: { title: "Made-up visits to Sampleton", note: "Made-up numbers", columns: ["Place", "2001", "2002", "2003"], rows: [["Park", 111, 222, 333], ["Library", 444, 555, 666]] as (string | number)[][] },
        },
        { rubric: "ielts_task2", minWords: 250, minutes: 40, stem: "Some made-up people like mornings. Others like evenings.\n\nDiscuss both views.\n\nWrite at least 250 words." },
      ],
    },
    speaking: [
      { part: 1, topic: "Made-up shoes", questions: ["Made-up shoes question one?", "Made-up shoes question two?"] },
      { part: 1, topic: "Made-up rain", questions: ["Made-up rain question one?", "Made-up rain question two?"] },
      { part: 2, topic: "Made-up day", questions: ["Describe a made-up day."], points: ["where it was", "what happened"] },
      { part: 3, topic: "Made-up days", questions: ["Made-up discussion one?", "Made-up discussion two?"] },
    ],
  };
}

const PLACES = ["Made-up shop", "Made-up park", "Made-up pool", "Made-up hall"];

/** The same made-up test with a Listening section and four recordings. */
export function fakeIeltsWithListening(formKey = "fake-ielts-1") {
  const group = (part: number, items: Record<string, unknown>[], options?: string[]) => ({ part, first: part * 10 - 9, last: part * 10, head: `Made-up instructions for Part ${part}.`, ...(options ? { options } : {}), items });
  const gaps = (part: number) => numbers(part * 10 - 9, part * 10).map((n) => ({ n, type: "gap", label: `Made-up note ${n}`, answer: [`listenword${n}`, `listen word ${n}`], why: fakeExplanation(`listening ${n}`) }));
  return {
    ...fakePracticeTest(formKey),
    listening: {
      minutes: 30,
      recordings: [1, 2, 3, 4].map((part) => ({
        part,
        title: `Made-up talk ${part}`,
        voices: [["A", "made up"]],
        intro: `Made-up introduction ${part}.`,
        lines: [["Speaker A", `Made-up secret script ${part}.`], ["PAUSE", 20], ["Speaker B", "Made-up reply."]] as (string | number)[][],
        audioFile: `made-up-part-${part}.mp3`,
      })),
      groups: [
        group(1, gaps(1)),
        group(2, numbers(11, 20).map((n) => ({ n, type: "match", label: `Made-up thing ${n}`, answer: PLACES[n % 4], why: fakeExplanation(`listening ${n}`) })), PLACES),
        group(3, numbers(21, 30).map((n) => ({ n, type: "single", stem: `Made-up talk question ${n}?`, options: ["First", "Second", "Third"], answer: "Second", why: fakeExplanation(`listening ${n}`) }))),
        group(4, gaps(4)),
      ],
    },
  };
}

type FakeExamQuestion = {
  n: number;
  section: string;
  type: string;
  stem: string;
  options?: string[];
  answer?: string | number | string[];
  rows?: { label: string; options: string[]; answer: string }[];
  why: string;
  skill: string;
  stim?: string;
  table?: { title: string; columns: string[]; rows: (string | number)[][] };
  chart?: { title: string; labels: string[]; values: number[] };
};

export const FAKE_SCALE = ["Made-up best", "Made-up good", "Made-up poor", "Made-up worst"];
const FAKE_SECTIONS = {
  UCAT: { name: "Decision Making", minutes: 8.5 },
  SAT: { name: "Math", minutes: 21 },
  GRE: { name: "Quantitative Reasoning", minutes: 18 },
  GMAT: { name: "Data Insights", minutes: 14 },
  LNAT: { name: "Multiple choice", minutes: 32 },
} as const;

/** A made-up SAT, GRE, GMAT, UCAT or LNAT file with one of each question type. */
export function fakeExam(exam: keyof typeof FAKE_SECTIONS, number = 1) {
  const { name, minutes } = FAKE_SECTIONS[exam];
  const base = (n: number, skill: string) => ({ n, section: name as string, why: fakeExplanation(n), skill });
  const questions: FakeExamQuestion[] = [
    { ...base(1, "Made-up reading"), type: "single", stem: "Made-up choice one?", options: ["Red", "Green", "Blue"], answer: "Green", stim: FILLER },
    { ...base(2, "Made-up reading"), type: "single", stem: "Made-up choice two?", options: ["Red", "Green", "Blue"], answer: "Blue", stim: FILLER },
    { ...base(3, "Made-up pairs"), type: "multi", stem: "Choose two made-up answers.", options: ["One", "Two", "Three", "Four"], answer: ["One", "Three"] },
    { ...base(4, "Made-up numbers"), type: "number", stem: "Type a made-up number.", answer: 1234, chart: { title: "Made-up chart", labels: ["Left", "Right"], values: [10, 40] } },
    { ...base(5, "Made-up rows"), type: "blanks", stem: "Fill the made-up rows.", rows: [{ label: "Made-up row A", options: ["Yes", "No"], answer: "Yes" }, { label: "Made-up row B", options: ["Up", "Down"], answer: "Down" }], table: { title: "Made-up table", columns: ["Place", "Count"], rows: [["Park", 7]] } },
  ];
  const sections: { name: string; minutes: number; questions: number }[] = [{ name, minutes, questions: 5 }];
  if (exam === "UCAT") {
    sections.push({ name: "Situational Judgement", minutes: 4.5, questions: 1 });
    questions.push({ n: 6, section: "Situational Judgement", type: "single", stem: "How good is this made-up idea?", options: [...FAKE_SCALE], answer: FAKE_SCALE[0], why: fakeExplanation(6), skill: "Made-up judgement" });
  }
  const titles = ["Made-up title one.", "Made-up title two.", "Made-up title three."];
  const essays: { title: string; minutes: number; choose: number; prompts: string[] }[] = exam === "LNAT" ? [{ title: "Essay", minutes: 40, choose: 1, prompts: titles }] : exam === "GRE" ? [{ title: "Analytical Writing", minutes: 30, choose: 1, prompts: titles.slice(0, 1) }] : [];
  return { formKey: `fake-${exam.toLowerCase()}-${number}`, exam, title: `Made-up ${exam} practice test ${number}`, status: "made up", origin: "made up", sections, questions, essays };
}
