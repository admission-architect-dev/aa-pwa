import type { Metadata } from "next";

import { pageMetadata } from "@/lib/seo/page-metadata";

import { EXAM_MENU, examHref, type ExamSlug, PRACTICE_TESTS_PATH } from "./exams";

type Seo = { title: string; description: string };

export const LIST_SEO: Seo = {
  title: "Practice tests and study plans",
  description: "Learn what the IELTS, SAT, GRE, GMAT, UCAT and LNAT are for, what's in each test, how to prepare week by week and where to find free practice tests.",
};

/** One title and description per exam: at most 60 and 145 to 160 characters, checked by a test. */
export const EXAM_SEO: Record<ExamSlug, Seo> = {
  ielts: { title: "IELTS Academic: 8-week study plan", description: "What IELTS Academic is for, what's in the Listening, Reading, Writing and Speaking parts, an 8-week study plan and where to practise for free online." },
  sat: { title: "SAT guide and 8-week study plan", description: "What the SAT is for, who should take it, what's in Reading and Writing and in Math, an 8-week self-study plan and where to find free SAT practice." },
  gre: { title: "GRE guide and 8-week study plan", description: "What the GRE General Test is for, which courses ask for it, what's in each part, an 8-week self-study plan and where to find free official practice." },
  gmat: { title: "GMAT guide and 8-week study plan", description: "What the GMAT is for, who needs it for an MBA or business master's, what's in its three sections, an 8-week self-study plan and free practice links." },
  ucat: { title: "UCAT guide and 8-week study plan", description: "What the UCAT is for in UK medicine and dentistry, what's in its four parts, how often you can take it, an 8-week self-study plan and free practice." },
  lnat: { title: "LNAT guide and 6-week study plan", description: "What the LNAT is for, which UK law degrees may ask for it, what's in the questions and the essay, a 6-week self-study plan and free LNAT practice." },
};

const imageOf = (path: string, name: string) => ({ url: `${path}/opengraph-image`, alt: `${name}: The Admission Architect` });

export const listMetadata = (): Metadata => pageMetadata({ ...LIST_SEO, path: PRACTICE_TESTS_PATH, image: imageOf(PRACTICE_TESTS_PATH, "Practice tests") });

export function examMetadata(slug: ExamSlug): Metadata {
  const exam = EXAM_MENU.find((item) => item.slug === slug)!;
  return pageMetadata({ ...EXAM_SEO[slug], path: examHref(slug), image: imageOf(examHref(slug), exam.name) });
}
