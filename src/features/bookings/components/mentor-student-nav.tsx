"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

/** The pages a mentor can open for one student, in tab order. "" is the student's documents. */
export const STUDENT_SECTIONS = [
  { path: "", label: "Documents" },
  { path: "shortlist", label: "University shortlist" },
  { path: "applications", label: "Applications" },
  { path: "career-test", label: "Career test" },
  { path: "chats", label: "Shared chats" },
] as const;

export function studentTabs(studentId: string, pathname: string) {
  const base = `/mentor/students/${studentId}`;
  const rest = pathname.startsWith(base) ? (pathname.slice(base.length).replace(/^\/+/, "").split("/")[0] ?? "") : null;
  return STUDENT_SECTIONS.map((section) => ({
    href: section.path ? `${base}/${section.path}` : base,
    label: section.label,
    current: rest === section.path,
  }));
}

const TAB = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold no-underline";

/** "Back to students" and the tab row shown on every page for one student. */
export function MentorStudentNav() {
  const pathname = usePathname();
  const { studentId } = useParams<{ studentId: string }>();
  return (
    <div className="mb-6 flex flex-col gap-3">
      <p>
        <Link href="/mentor/students" className="inline-flex min-h-11 items-center gap-1 font-semibold text-link underline">
          <span aria-hidden="true">←</span> Back to students
        </Link>
      </p>
      <nav aria-label="This student">
        <ul className="flex flex-wrap gap-2">
          {studentTabs(studentId, pathname).map((tab) => (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={tab.current ? "page" : undefined}
                className={tab.current ? `${TAB} border-brand bg-brand text-on-brand` : `${TAB} border-line bg-surface text-brand hover:border-brand`}
              >
                {tab.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
