import type { ReactNode } from "react";

import { formatMoney } from "@/features/payments/money";

import { COUNTRY_NAMES, FIT_LABELS, LEVEL_LABELS, MONTHS } from "../constants/university.constants";
import type { Fit } from "../matching";
import type { StudentCourse } from "../server/universities";

const FIT_CLASSES: Record<Fit, string> = {
  reach: "border-warning/40 bg-warning/10 text-ink",
  target: "border-brand/40 bg-brand-soft text-ink",
  safe: "border-success/40 bg-success/10 text-ink",
};

/** One course as students see it (UNI-03 fields only). Used in results, favourites and shortlists. */
export function CourseCard({ course, fit, reasons, children }: { course: StudentCourse; fit?: Fit; reasons?: string[]; children?: ReactNode }) {
  return (
    <article className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{course.courseName}</h3>
          <p className="text-sm text-ink-muted">
            {course.universityName} · {course.city ? `${course.city}, ` : ""}
            {COUNTRY_NAMES[course.country] ?? course.country}
          </p>
        </div>
        {fit ? <span className={`rounded-full border px-3 py-1 text-sm font-semibold ${FIT_CLASSES[fit]}`}>{FIT_LABELS[fit]}</span> : null}
      </header>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-ink-muted">Tuition: </dt>
          <dd className="inline font-semibold">
            {formatMoney(course.tuition.amountMinor, course.tuition.currency)} a year ({course.tuition.academicYear})
          </dd>
        </div>
        <div>
          <dt className="inline text-ink-muted">Fee checked: </dt>
          <dd className="inline">
            <a href={course.tuition.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
              {course.tuition.verifiedOn}
            </a>
            {course.checkCurrentFee ? <span className="ml-2 rounded bg-warning/15 px-2 py-0.5 text-xs font-semibold">Check current fee</span> : null}
          </dd>
        </div>
        <div>
          <dt className="inline text-ink-muted">Level: </dt>
          <dd className="inline">
            {LEVEL_LABELS[course.level]}, {course.durationMonths} months
          </dd>
        </div>
        <div>
          <dt className="inline text-ink-muted">Starts: </dt>
          <dd className="inline">{course.intakes.length ? course.intakes.map((month) => MONTHS[month - 1]).join(", ") : "Not listed"}</dd>
        </div>
        {course.englishIelts !== null ? (
          <div>
            <dt className="inline text-ink-muted">IELTS: </dt>
            <dd className="inline">{course.englishIelts}</dd>
          </div>
        ) : null}
        {course.academicNote ? (
          <div>
            <dt className="inline text-ink-muted">Grades: </dt>
            <dd className="inline">{course.academicNote}</dd>
          </div>
        ) : null}
        {course.ranking ? (
          <div>
            <dt className="inline text-ink-muted">Ranking: </dt>
            <dd className="inline">
              #{course.ranking.rank} ({course.ranking.source} {course.ranking.year})
            </dd>
          </div>
        ) : null}
        {course.deadline ? (
          <div>
            <dt className="inline text-ink-muted">Apply by: </dt>
            <dd className="inline">{course.deadline}</dd>
          </div>
        ) : null}
      </dl>
      {reasons && reasons.length > 0 ? (
        <ul className="list-disc pl-5 text-sm text-ink-muted">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <a href={course.courseUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-brand-strong underline">
          Course page
        </a>
        {children}
      </div>
    </article>
  );
}
