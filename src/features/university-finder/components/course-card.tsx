import Link from "next/link";
import type { ReactNode } from "react";

import { StatusPill, type StatusTone } from "@/components/ui/status-pill";
import { formatMoney } from "@/features/payments/money";
import { formatDate } from "@/lib/time/format-date";

import { COUNTRY_NAMES, ENTRY_ROUTE_LABELS, FIT_LABELS, LEVEL_LABELS, MONTHS } from "../constants/university.constants";
import { hasNoTuitionFee, MISSING_FEE, NO_TUITION_FEE, semesterNote } from "../fee-text";
import type { Fit } from "../matching";
import type { StaffCourse, StudentCourse } from "../server/universities";

/** The fit is always written ("Reach", "Target", "Safe", "Fit unknown"); colour only adds to it. */
const FIT_TONES: Record<Fit, StatusTone> = { reach: "warning", target: "neutral", safe: "success", unknown: "neutral" };

type CourseCardProps = {
  /** Fee source and checked date only exist on StaffCourse (QA #36): the server never sends them to students. */
  course: StudentCourse | StaffCourse;
  fit?: Fit;
  reasons?: string[];
  /** A richer block in place of `reasons`: "Why this fits you" or "How you match" on the right-fit results. */
  why?: ReactNode;
  /**
   * Staff views only (admin, studio, counsellor shortlist tools). Students never see where a fee
   * was verified or when (CLAUDE.md product rules, QA #13): leave this off on student pages.
   */
  showFeeSource?: boolean;
  children?: ReactNode;
};

/** One course card (Student-Finder). Used in results, favourites, shortlists and staff catalogue views. */
export function CourseCard({ course, fit, reasons, why, showFeeSource = false, children }: CourseCardProps) {
  const months = course.durationMonths;
  const length = months % 12 === 0 ? `${months / 12} year${months === 12 ? "" : "s"}` : `${months} months`;
  // No start dates yet: leave the line out rather than say "not listed" on every card (QA, 17 Dec).
  const intakes = course.intakes.length ? ` · ${course.intakes.map((month) => MONTHS[month - 1]).join(", ")}` : "";
  const free = hasNoTuitionFee(course.tuition);
  const contribution = semesterNote(course.country, free);
  return (
    <article className="grid gap-4 rounded-[22px] border border-line bg-surface p-5 sm:grid-cols-[1fr_auto]">
      <div className="flex min-w-0 flex-col gap-2">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-lg font-extrabold text-brand">{course.courseName}</h3>
          {fit ? <StatusPill tone={FIT_TONES[fit]}>{FIT_LABELS[fit]}</StatusPill> : null}
        </header>
        <p className="text-sm text-ink-muted">
          {course.universityName} · {course.city ? `${course.city}, ` : ""}
          {COUNTRY_NAMES[course.country] ?? course.country} · {LEVEL_LABELS[course.level]}, {length}
          {intakes}
        </p>
        {reasons && reasons.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm text-ink">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        ) : null}
        {why}
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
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
          {course.deadline && !course.deadlinePassed ? (
            <div>
              <dt className="inline text-ink-muted">Apply by: </dt>
              <dd className="inline">{formatDate(course.deadline)}</dd>
            </div>
          ) : null}
          {course.deadline && course.deadlinePassed ? (
            // R154: some universities still take applications after the date, so point students to us.
            <div>
              <dt className="inline text-ink-muted">Deadline was </dt>
              <dd className="inline">
                {formatDate(course.deadline)}
                {showFeeSource ? null : (
                  <>
                    .{" "}
                    <Link href="/contact?utm_source=university-finder" className="text-link underline">
                      Ask us if you can still apply
                    </Link>
                  </>
                )}
              </dd>
            </div>
          ) : null}
          {course.entryRoute ? (
            <div>
              <dt className="inline text-ink-muted">Entry: </dt>
              <dd className="inline">{ENTRY_ROUTE_LABELS[course.entryRoute]}</dd>
            </div>
          ) : null}
          {course.qualificationType ? (
            <div>
              <dt className="inline text-ink-muted">Qualification: </dt>
              <dd className="inline">{course.qualificationType}</dd>
            </div>
          ) : null}
          {course.campus ? (
            <div>
              <dt className="inline text-ink-muted">Campus: </dt>
              <dd className="inline">{course.campus}</dd>
            </div>
          ) : null}
          {course.features.length > 0 ? (
            <div>
              <dt className="inline text-ink-muted">Options: </dt>
              <dd className="inline">{course.features.join(" · ")}</dd>
            </div>
          ) : null}
          {showFeeSource && course.tuition && "sourceUrl" in course.tuition ? (
            <div>
              <dt className="inline text-ink-muted">Fee checked: </dt>
              <dd className="inline">
                <a href={course.tuition.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                  {formatDate(course.tuition.verifiedOn)}
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
      <div className="flex flex-col gap-3 sm:items-end sm:text-right">
        {course.tuition ? (
          <div>
            <p>
              <span className="text-xl font-extrabold text-brand">{free ? NO_TUITION_FEE : formatMoney(course.tuition.amountMinor, course.tuition.currency)}</span>
              <span className="text-sm text-ink-muted">{free ? ` (${course.tuition.academicYear})` : ` / year (${course.tuition.academicYear})`}</span>
            </p>
            {contribution ? <p className="mt-1 text-sm text-ink-muted sm:max-w-56">{contribution}</p> : null}
          </div>
        ) : (
          // A course can show before its fee is confirmed: point to the university's own page.
          <p className="text-sm">
            <span className="font-semibold">{MISSING_FEE}</span>{" "}
            <a href={course.courseUrl} target="_blank" rel="noopener noreferrer" className="text-link underline">
              on the university&apos;s course page
            </a>
          </p>
        )}
        {course.tuition && course.checkCurrentFee ? <StatusPill tone="warning">Check current fee</StatusPill> : null}
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {children}
          <a
            href={course.courseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center rounded-control border border-line-strong px-4 text-sm font-bold text-brand no-underline hover:border-brand"
          >
            Course page
          </a>
        </div>
      </div>
    </article>
  );
}
