import type { Metadata } from "next";

import { InternshipCourseFromParams } from "@/features/content/components/internship-pages";
import { internshipHref } from "@/features/content/constants/services";
import { getInternshipCourse, INTERNSHIP_COURSES } from "@/features/content/constants/virtual-internships";
import { pageMetadata } from "@/lib/seo/page-metadata";

/** Every course is prerendered. Any other address is a 404. */
export function generateStaticParams() {
  return INTERNSHIP_COURSES.map((course) => ({ course: course.slug }));
}

export async function generateMetadata({ params }: PageProps<"/virtual-internships-for-students/[course]">): Promise<Metadata> {
  const course = getInternshipCourse((await params).course);
  if (!course) return {};
  return pageMetadata({ title: course.seo.title, absolute: true, description: course.seo.description, path: internshipHref(course.slug) });
}

export default function InternshipCourseRoute({ params }: PageProps<"/virtual-internships-for-students/[course]">) {
  return <InternshipCourseFromParams params={params} />;
}
