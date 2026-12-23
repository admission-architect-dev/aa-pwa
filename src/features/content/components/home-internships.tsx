import Link from "next/link";
import clsx from "clsx";

import { buttonClassName } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/section-header";

import { VIRTUAL_INTERNSHIPS_PATH } from "../constants/services";
import { INTERNSHIPS_SUMMARY, InternshipCourseCards } from "./internship-course-cards";

/** The four virtual internships, straight after "How it works" (owner, 24 Dec 2026). */
export function HomeInternships() {
  return (
    <section aria-labelledby="home-internships-title" className="border-t border-line">
      <div className="mx-auto flex max-w-content flex-col gap-9 px-4 py-16 sm:px-6 md:py-20">
        <SectionHeader id="home-internships-title" eyebrow="For school students" title="Virtual internships" intro={INTERNSHIPS_SUMMARY} />
        <InternshipCourseCards />
        <Link href={VIRTUAL_INTERNSHIPS_PATH} className={clsx(buttonClassName({ size: "lg" }), "self-start")}>
          See our virtual internships
        </Link>
      </div>
    </section>
  );
}
