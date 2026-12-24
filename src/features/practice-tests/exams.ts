/**
 * The six exams, in menu order, with the short text the menu needs. Kept apart from
 * content.ts so the menu and the proxy don't load the whole page text.
 */
export const EXAM_MENU = [
  { slug: "ielts", name: "IELTS Academic", line: "English test for study abroad" },
  { slug: "sat", name: "SAT", line: "Bachelor's degrees, mainly in the USA" },
  { slug: "gre", name: "GRE General Test", line: "Master's and PhD" },
  { slug: "gmat", name: "GMAT", line: "MBA and business master's" },
  { slug: "ucat", name: "UCAT", line: "Medicine and dentistry in the UK" },
  { slug: "lnat", name: "LNAT", line: "Law at some UK universities" },
] as const;
export type ExamSlug = (typeof EXAM_MENU)[number]["slug"];
export const EXAM_SLUGS: readonly ExamSlug[] = EXAM_MENU.map((exam) => exam.slug);

export const PRACTICE_TESTS_PATH = "/practice-tests";
export const examHref = (slug: ExamSlug) => `${PRACTICE_TESTS_PATH}/${slug}`;
export const isExamSlug = (value: string): value is ExamSlug => (EXAM_SLUGS as readonly string[]).includes(value);
