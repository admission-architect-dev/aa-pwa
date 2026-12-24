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
