import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ExamPage } from "@/features/practice-tests/components/exam-pages";
import { EXAM_SLUGS, isExamSlug } from "@/features/practice-tests/exams";
import { examMetadata } from "@/features/practice-tests/seo";

/** Every exam is prerendered. Any other address is a 404 (see proxy.ts). */
export function generateStaticParams() {
  return EXAM_SLUGS.map((exam) => ({ exam }));
}

export async function generateMetadata({ params }: PageProps<"/practice-tests/[exam]">): Promise<Metadata> {
  const { exam } = await params;
  return isExamSlug(exam) ? examMetadata(exam) : {};
}

export default async function ExamRoute({ params }: PageProps<"/practice-tests/[exam]">) {
  const { exam } = await params;
  if (!isExamSlug(exam)) notFound();
  return <ExamPage slug={exam} />;
}
