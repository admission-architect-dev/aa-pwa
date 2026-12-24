import type { ExamKey } from "@/features/mock-engine/constants/engine.constants";

import plans from "./data/prep-plans.json";
import pages from "./data/test-pages.json";

/** The six exams, in menu order. The slug is the public address: /practice-tests/ielts. */
export const EXAM_SLUGS = ["ielts", "sat", "gre", "gmat", "ucat", "lnat"] as const;
export type ExamSlug = (typeof EXAM_SLUGS)[number];

export const slugOf = (exam: ExamKey) => exam.toLowerCase() as ExamSlug;
export const examOf = (slug: ExamSlug) => slug.toUpperCase() as ExamKey;
export const isExamSlug = (value: string): value is ExamSlug => (EXAM_SLUGS as readonly string[]).includes(value);

export type PlanWeek = { title: string; what: string; goal: string };
export type StudyPlanText = { title: string; rhythm: string; adjust: string[]; weeks: PlanWeek[] };

/** The owner's study plans (data/prep-plans.json), week by week. */
export function studyPlan(slug: ExamSlug): StudyPlanText {
  const plan = plans.plans[slug];
  return { ...plan, weeks: plan.weeks.map(([title = "", what = "", goal = ""]) => ({ title, what, goal })) };
}

export function officialPractice(slug: ExamSlug): { label: string; href: string } {
  const [label = "", href = ""] = plans.officialPractice[slug];
  return { label, href };
}

export type ExamPageText = {
  name: string;
  menuLine: string;
  intro: string;
  usedFor: string;
  whyItMatters: string;
  howItHelps: string[];
  goodToKnow: string;
  whoShouldTakeIt: string;
  facts: { label: string; value: string }[];
  realTestParts: { part: string; what: string; minutes: number }[];
  source: { label: string; href: string };
  ourPracticeTest: string[];
};

/** The owner's page text (data/test-pages.json). */
export function examPage(slug: ExamSlug): ExamPageText {
  const page = pages[slug];
  return { ...page, facts: page.facts.map(([label = "", value = ""]) => ({ label, value })), source: { label: page.source[0] ?? "", href: page.source[1] ?? "" } };
}
