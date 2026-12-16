import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { getSetting } from "@/features/settings/server/settings";
import type { SessionUser } from "@/lib/auth/session";
import { getServerDeps } from "@/lib/server-deps";
import { formatDate } from "@/lib/time/format-date";

import { COUNTRY_NAMES } from "../constants/university.constants";
import { canManageShortlist, getUniversityForStaff, listFavourites, listUniversitiesForStaff, type StaffCourse, staffShortlist, staleFeeReport, studentShortlist, toStaffCourse } from "../server/universities";
import { CourseForm, type CourseFormValues, ShortlistItemForm, UniversityForm } from "./catalogue-forms";
import { CourseCard } from "./course-card";

const now = () => getServerDeps().clock.now();
const today = () => now().toISOString().slice(0, 10);

/** The catalogue list with a stale-fee count per university (UNI-02). */
export async function CatalogueList({ basePath, canImport = false }: { basePath: string; canImport?: boolean }) {
  const [universities, countries] = await Promise.all([listUniversitiesForStaff(now()), getSetting("uni.countries")]);
  const linkClass = "inline-flex min-h-11 items-center rounded-control border border-line-strong bg-surface px-4 text-sm font-bold text-brand no-underline hover:border-brand";
  return (
    <div className="mt-6 flex flex-col gap-10">
      <p className="flex flex-wrap gap-3">
        <Link href={`${basePath}/stale-fees`} className={linkClass}>
          Fees to re-check (older than 12 months)
        </Link>
        {canImport ? (
          <>
            <Link href={`${basePath}/import`} className={linkClass}>
              Import catalogue
            </Link>
            <Link href={`${basePath}/visibility`} className={linkClass}>
              Show to students
            </Link>
          </>
        ) : null}
      </p>
      {universities.length === 0 ? (
        <EmptyState title="No universities yet" description="Add the first one below." />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {universities.map((university) => (
            <li key={university.id} className="flex flex-wrap items-center justify-between gap-x-3 px-4 py-2">
              <Link href={`${basePath}/${university.id}`} className="inline-flex min-h-11 items-center font-semibold text-link underline">
                {university.name}
              </Link>
              <span className="text-sm text-ink-muted">
                {COUNTRY_NAMES[university.country] ?? university.country} · {university.courses} course{university.courses === 1 ? "" : "s"}
                {university.staleFees > 0 ? <span className="ml-2 font-semibold text-warning">{university.staleFees} fee{university.staleFees === 1 ? "" : "s"} to re-check</span> : null}
                {university.missingFees > 0 ? <span className="ml-2">· {university.missingFees} without a fee</span> : null}
                {!university.active ? " · hidden" : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <section aria-labelledby="new-university">
        <h2 id="new-university" className="mb-3 text-lg font-semibold">
          Add a university
        </h2>
        <UniversityForm countries={countries} basePath={basePath} />
      </section>
    </div>
  );
}

/** One university with its courses; `editCourseId` opens a course in the form. */
export async function UniversityEditor({ universityId, basePath, editCourseId }: { universityId: string; basePath: string; editCourseId?: string }) {
  if (!/^[\w-]{1,64}$/.test(universityId)) notFound();
  const [found, countries] = await Promise.all([getUniversityForStaff(universityId, now()), getSetting("uni.countries")]);
  if (!found) notFound();
  const { university, courses } = found;
  const editing = courses.find((course) => course.courseId === editCourseId);
  const initial: CourseFormValues | undefined = editing
    ? {
        courseId: editing.courseId,
        name: editing.courseName,
        level: editing.level,
        subject: editing.subject,
        durationMonths: editing.durationMonths,
        intakes: editing.intakes,
        tuition: editing.tuition,
        englishIelts: editing.englishIelts,
        englishNote: editing.englishNote,
        academicMinPercent: editing.academicMinPercent,
        academicNote: editing.academicNote,
        deadline: editing.deadline,
        courseUrl: editing.courseUrl,
        internalNotes: editing.internalNotes,
        active: editing.active,
        entryRoute: editing.entryRoute,
        qualificationType: editing.qualificationType,
        campus: editing.campus,
        features: editing.features,
      }
    : undefined;
  return (
    <div className="mt-6 flex flex-col gap-10">
      <p>
        <Link href={basePath} className="inline-flex min-h-11 items-center text-sm font-semibold text-link underline">
          ← All universities
        </Link>
      </p>
      <UniversityForm
        key={university.updatedAt.toISOString()}
        countries={countries}
        basePath={basePath}
        initial={{ universityId: university._id, name: university.name, country: university.country, city: university.city, website: university.website, rankings: university.rankings, internal: university.internal, active: university.active }}
      />
      <section aria-labelledby="courses" className="flex flex-col gap-3">
        <h2 id="courses" className="text-lg font-semibold">
          Courses
        </h2>
        {courses.length === 0 ? <p className="text-ink-muted">No courses yet.</p> : null}
        <ul className="flex flex-col gap-3">
          {courses.map((course) => (
            <li key={course.courseId}>
              <CourseCard course={course} showFeeSource>
                <Link href={`${basePath}/${university._id}?course=${course.courseId}#course-form`} className="inline-flex min-h-11 items-center rounded-control border border-line-strong px-4 text-sm font-bold text-brand no-underline hover:border-brand">
                  Edit
                </Link>
                {!course.active ? <span className="text-sm text-ink-muted">Hidden</span> : null}
              </CourseCard>
              {course.feeReviewNote ? (
                <p className="mt-1 rounded-control border border-line bg-canvas px-3 py-2 text-sm">
                  <span className="font-semibold">Staff only: </span>
                  {course.feeReviewNote}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
      <section id="course-form" aria-labelledby="course-form-heading">
        <h2 id="course-form-heading" className="mb-3 text-lg font-semibold">
          {editing ? `Edit ${editing.courseName}` : "Add a course"}
        </h2>
        <CourseForm key={editing?.courseId ?? "new"} universityId={university._id} initial={initial} today={today()} />
      </section>
    </div>
  );
}

/** UNI-02 stale-data report. */
export async function StaleFeeList({ basePath }: { basePath: string }) {
  const rows = await staleFeeReport(now());
  if (rows.length === 0) return <EmptyState title="All fees are current" description="Every fee was checked in the last 12 months." />;
  return (
    <ul className="mt-6 divide-y divide-line rounded-card border border-line bg-surface">
      {rows.map((row) => (
        <li key={row.courseId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span>
            <Link href={`${basePath}/${row.universityId}?course=${row.courseId}#course-form`} className="font-semibold underline">
              {row.universityName}: {row.courseName}
            </Link>
            {!row.active ? <span className="text-sm text-ink-muted"> (hidden)</span> : null}
          </span>
          <span className="text-sm text-ink-muted">
            Checked {formatDate(row.verifiedOn)} ·{" "}
            <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
              source
            </a>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** UNI-04: a counsellor turns a student's favourites into the official shortlist. */
export async function ShortlistManager({ user, studentId }: { user: SessionUser; studentId: string }) {
  if (!/^[\w-]{1,64}$/.test(studentId) || !(await canManageShortlist(user, studentId))) notFound();
  const at = now();
  // QA #36: fee sources, internal notes and partner status are for staff (shortlist:manage); assigned mentors get the student view.
  const staff = user.permissions.has("shortlist:manage");
  const [entries, favourites] = staff
    ? await Promise.all([staffShortlist(studentId, at), listFavourites(studentId, at, toStaffCourse)])
    : await Promise.all([studentShortlist(studentId, at), listFavourites(studentId, at)]);
  const onList = new Set(entries.map((entry) => entry.course.courseId));
  const exportHref = (format: string) => `/api/v1/universities/shortlist-export?format=${format}&studentId=${encodeURIComponent(studentId)}`;
  return (
    <div className="mt-6 flex flex-col gap-10">
      <section aria-labelledby="shortlist" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="shortlist" className="text-lg font-semibold">
            Shortlist ({entries.length})
          </h2>
          <span className="flex flex-wrap gap-x-4 text-sm">
            <a href={exportHref("csv")} className="inline-flex min-h-11 items-center font-bold text-link underline">
              Download for Excel
            </a>
            <a href={exportHref("pdf")} className="inline-flex min-h-11 items-center font-bold text-link underline">
              Download PDF
            </a>
          </span>
        </div>
        {entries.length === 0 ? <p className="text-ink-muted">Nothing on the shortlist yet. Add courses from the student&apos;s favourites below.</p> : null}
        <ul className="flex flex-col gap-3">
          {entries.map((entry) => (
            <li key={entry.course.courseId}>
              <CourseCard course={entry.course} showFeeSource>
                {"universityInternal" in entry.course && (entry.course as StaffCourse).universityInternal.partner ? <span className="text-sm text-ink-muted">Partner (internal)</span> : null}
                <ShortlistItemForm studentId={studentId} courseId={entry.course.courseId} comment={entry.comment} onList />
              </CourseCard>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="favourites" className="flex flex-col gap-3">
        <h2 id="favourites" className="text-lg font-semibold">
          Student&apos;s favourites
        </h2>
        {favourites.filter((course) => !onList.has(course.courseId)).length === 0 ? <p className="text-ink-muted">No other saved courses.</p> : null}
        <ul className="flex flex-col gap-3">
          {favourites
            .filter((course) => !onList.has(course.courseId))
            .map((course) => (
              <li key={course.courseId}>
                <CourseCard course={course} showFeeSource>
                  <ShortlistItemForm studentId={studentId} courseId={course.courseId} comment="" onList={false} />
                </CourseCard>
              </li>
            ))}
        </ul>
      </section>
    </div>
  );
}
