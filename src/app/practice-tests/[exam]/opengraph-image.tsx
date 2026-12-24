import { EXAM_MENU } from "@/features/practice-tests/exams";
import { shareImage } from "@/lib/seo/share-image";

export const alt = "Test guide and study plan: The Admission Architect";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export function generateStaticParams() {
  return EXAM_MENU.map((exam) => ({ exam: exam.slug }));
}

/** Each exam's own share image. Outside the (public) group, so its address stays plain. */
export default async function Image({ params }: { params: Promise<{ exam: string }> }) {
  const { exam: slug } = await params;
  const exam = EXAM_MENU.find((item) => item.slug === slug);
  return shareImage(exam?.name ?? "Practice tests", exam ? `${exam.line}. What's in the test, a study plan and free practice.` : "Test guides and study plans");
}
