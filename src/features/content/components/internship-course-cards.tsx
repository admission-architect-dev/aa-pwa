import Link from "next/link";

import { internshipHref } from "../constants/services";
import { INTERNSHIP_COURSES } from "../constants/virtual-internships";

/** One line about the programme, for the home page and the student Internships tab. */
export const INTERNSHIPS_SUMMARY = "Four-week, online, mentor-supervised projects for ages 13 to 18, with a certificate.";

/** The four virtual internships, each linking to its public page. No price: that stays beside "Enrol now". */
export function InternshipCourseCards() {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {INTERNSHIP_COURSES.map((course) => (
        <li key={course.slug} className="relative flex flex-col gap-2 rounded-card border border-line bg-surface p-6 transition-shadow hover:shadow-[0_14px_36px_rgba(15,49,82,0.12)]">
          <h3 className="text-lg leading-snug font-extrabold text-brand">
            {/* The link covers the whole card. */}
            <Link href={internshipHref(course.slug)} className="text-brand no-underline after:absolute after:inset-0 after:rounded-card hover:underline">
              {course.name}
            </Link>
          </h3>
          <p className="text-[0.9375rem] leading-relaxed text-ink-muted">{course.tagline}</p>
          <span aria-hidden="true" className="mt-auto pt-2 font-extrabold text-gold-ink">
            →
          </span>
        </li>
      ))}
    </ul>
  );
}
