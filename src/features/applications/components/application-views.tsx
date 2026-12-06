import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { StatusPill, type StatusTone } from "@/components/ui/status-pill";
import { getSetting } from "@/features/settings/server/settings";
import { COUNTRY_NAMES, MONTHS } from "@/features/university-finder/constants/university.constants";
import type { SessionUser } from "@/lib/auth/session";
import { getServerDeps } from "@/lib/server-deps";

import { type ApplicationStatus, ROUTE_LABELS, STATUS_LABELS } from "../constants";
import { canManageApplications, getApplication, hasCalendarFeed, listApplications } from "../server/applications";
import { ApplicationForm, ApproveItemButton, CalendarFeedControls, DeleteApplicationButton } from "./application-forms";

const CHECK_LABELS = { missing: "Missing", uploaded: "Uploaded, waiting for approval", approved: "Approved by counsellor" } as const;
const CHECK_TONES: Record<keyof typeof CHECK_LABELS, StatusTone> = { missing: "danger", uploaded: "warning", approved: "success" };

/** Pill colour for each status; the pill always shows the status word too. */
export const STATUS_TONES: Record<ApplicationStatus, StatusTone> = {
  planning: "neutral",
  documents_pending: "warning",
  ready: "neutral",
  submitted: "success",
  interview: "warning",
  offer_conditional: "success",
  offer_unconditional: "success",
  rejected: "danger",
  withdrawn: "neutral",
  enrolled: "success",
};

/** Mockup summary tiles: Planning, Documents pending, Submitted, Offers. */
export function summaryCounts(statuses: readonly ApplicationStatus[]): { label: string; value: number }[] {
  const count = (...wanted: ApplicationStatus[]) => statuses.filter((status) => wanted.includes(status)).length;
  return [
    { label: "Planning", value: count("planning", "ready") },
    { label: "Documents pending", value: count("documents_pending") },
    { label: "Submitted", value: count("submitted", "interview") },
    { label: "Offers", value: count("offer_conditional", "offer_unconditional", "enrolled") },
  ];
}

function deadlineText(deadline: string | null, daysLeft: number | null, flagged: boolean): string {
  if (!deadline) return "No deadline set";
  if (flagged) return `${deadline} (entered after it passed)`;
  if (daysLeft !== null && daysLeft < 0) return `${deadline} (passed)`;
  return daysLeft === null ? deadline : `${deadline} · ${daysLeft === 0 ? "today" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`}`;
}

const SECTION_TITLE = "text-lg font-extrabold text-brand";
const PANEL = "rounded-[22px] border border-line bg-surface";

function DocumentsBar({ done, total }: { done: number; total: number }) {
  if (total === 0) return <span className="text-sm text-ink-muted">None listed</span>;
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="h-1.5 w-16 overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-link" style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </span>
      <span className="text-sm font-semibold text-ink">
        {done}/{total}
        <span className="sr-only"> documents approved</span>
      </span>
    </span>
  );
}

/**
 * The applications for one student, with the add form. Students see their own;
 * counsellors pass `studentId` (the caller has checked access).
 */
export async function ApplicationList({ user, studentId, detailBasePath, showCalendar }: { user: SessionUser; studentId: string; detailBasePath: string; showCalendar: boolean }) {
  if (!/^[\w-]{1,64}$/.test(studentId) || !(await canManageApplications(user, studentId))) notFound();
  const now = getServerDeps().clock.now();
  const [applications, countries, feed] = await Promise.all([listApplications(studentId, now), getSetting("uni.countries"), showCalendar ? hasCalendarFeed(user.id) : Promise.resolve(false)]);
  const where = (application: (typeof applications)[number]) =>
    `${COUNTRY_NAMES[application.country] ?? application.country} · ${ROUTE_LABELS[application.route]}`;
  const intake = (application: (typeof applications)[number]) => `${MONTHS[application.intake.month - 1]} ${application.intake.year}`;
  return (
    <div className="mt-6 flex flex-col gap-8">
      {applications.length === 0 ? (
        <EmptyState title="No applications yet" description="Add each university you apply to, so deadlines and documents are tracked in one place." />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {summaryCounts(applications.map((application) => application.status)).map((tile) => (
              <div key={tile.label} className={`${PANEL} px-4 py-3`}>
                <dt className="text-sm font-bold text-ink-muted">{tile.label}</dt>
                <dd className="text-2xl font-extrabold text-brand">{tile.value}</dd>
              </div>
            ))}
          </dl>

          <div className={`${PANEL} hidden overflow-hidden md:block`}>
            <table className="w-full text-left text-sm">
              <thead className="bg-canvas text-xs font-bold tracking-[0.04em] text-ink-muted uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3">University &amp; course</th>
                  <th scope="col" className="px-4 py-3">Intake</th>
                  <th scope="col" className="px-4 py-3">Deadline</th>
                  <th scope="col" className="px-4 py-3">Documents</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {applications.map((application) => (
                  <tr key={application.id} className="align-middle">
                    <td className="px-4 py-3">
                      <p className="font-bold text-brand">{application.universityName}</p>
                      <p className="text-ink-muted">
                        {application.courseName} · {where(application)}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{intake(application)}</td>
                    <td className="px-4 py-3">{deadlineText(application.deadline, application.daysLeft, application.deadlineFlagged)}</td>
                    <td className="px-4 py-3">
                      <DocumentsBar done={application.checklistDone} total={application.checklistTotal} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={STATUS_TONES[application.status]}>{application.statusLabel}</StatusPill>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`${detailBasePath}/${application.id}`} className="inline-flex min-h-11 items-center font-bold text-link underline-offset-2 hover:underline">
                        Open<span className="sr-only"> {application.universityName}</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {applications.map((application) => (
              <li key={application.id}>
                <Link href={`${detailBasePath}/${application.id}`} className={`${PANEL} flex flex-col gap-2 p-4 no-underline hover:border-brand`}>
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-bold text-brand">{application.universityName}</span>
                    <StatusPill tone={STATUS_TONES[application.status]}>{application.statusLabel}</StatusPill>
                  </span>
                  <span className="text-sm text-ink-muted">
                    {application.courseName} · {where(application)} · {intake(application)}
                  </span>
                  <span className="text-sm text-ink">{deadlineText(application.deadline, application.daysLeft, application.deadlineFlagged)}</span>
                  <DocumentsBar done={application.checklistDone} total={application.checklistTotal} />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <section aria-labelledby="add-application" className={`${PANEL} p-5 sm:p-6`}>
        <h2 id="add-application" className={`${SECTION_TITLE} mb-4`}>
          Add an application
        </h2>
        <ApplicationForm countries={countries} studentId={studentId === user.id ? undefined : studentId} detailBasePath={detailBasePath} thisYear={now.getUTCFullYear()} />
      </section>
      {showCalendar ? (
        <section aria-labelledby="calendar" className={`${PANEL} p-5 sm:p-6`}>
          <h2 id="calendar" className={`${SECTION_TITLE} mb-1`}>
            Calendar
          </h2>
          <p className="mb-3 text-sm text-ink-muted">Add your deadlines and mentor sessions to Google Calendar, Outlook or your phone with a private link.</p>
          <CalendarFeedControls hasFeed={feed} />
        </section>
      ) : null}
    </div>
  );
}

/** One application: checklist (APP-02), edit form, status history (APP-01). */
export async function ApplicationDetailView({ user, applicationId, listPath, listLabel = "All applications" }: { user: SessionUser; applicationId: string; listPath: string; listLabel?: string }) {
  const detail = await getApplication(user, applicationId);
  if (!detail) notFound();
  const { application, checklist, canApprove } = detail;
  const countries = await getSetting("uni.countries");
  const timeFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });
  return (
    <div className="mt-6 flex flex-col gap-6">
      <p>
        <Link href={listPath} className="inline-flex min-h-11 items-center text-sm font-bold text-link underline-offset-2 hover:underline">
          ← {listLabel}
        </Link>
      </p>
      <div className={`${PANEL} flex flex-wrap items-center justify-between gap-3 p-5`}>
        <div>
          <p className="text-lg font-extrabold text-brand">{application.universityName}</p>
          <p className="text-sm text-ink-muted">{application.courseName}</p>
        </div>
        <StatusPill tone={STATUS_TONES[application.status]}>{STATUS_LABELS[application.status]}</StatusPill>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
      <section aria-labelledby="checklist" className={`${PANEL} flex flex-col gap-3 p-5 sm:p-6`}>
        <h2 id="checklist" className={SECTION_TITLE}>
          Document checklist
        </h2>
        {checklist.length === 0 ? <p className="text-ink-muted">No documents are listed for this destination.</p> : null}
        <ul className="divide-y divide-line">
          {checklist.map((item) => (
            <li key={`${item.typeKey}-${item.slot}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span className="font-semibold text-ink">{item.title}</span>
              <span className="flex flex-wrap items-center gap-2">
                <StatusPill tone={CHECK_TONES[item.status]}>{CHECK_LABELS[item.status]}</StatusPill>
              {canApprove && item.status !== "missing" ? (
                <ApproveItemButton applicationId={application._id} typeKey={item.typeKey} slot={item.slot} approved={item.status === "approved"} />
              ) : null}
              </span>
            </li>
          ))}
        </ul>
        {user.id === application.studentId ? (
          <p className="text-sm">
            Upload these in your{" "}
            <Link href="/documents" className="font-semibold text-link underline">
              document vault
            </Link>
            . Your counsellor approves each one.
          </p>
        ) : null}
      </section>
      <section aria-labelledby="history" className={`${PANEL} p-5 sm:p-6`}>
        <h2 id="history" className={`${SECTION_TITLE} mb-4`}>
          Status history
        </h2>
        <ol className="flex flex-col">
          {application.history.map((entry) => (
            <li key={`${entry.at}-${entry.status}`} className="relative flex gap-3 pb-4 last:pb-0">
              <span aria-hidden="true" className="mt-1.5 size-3 shrink-0 rounded-full bg-brand" />
              <span>
                <span className="block font-bold text-ink">{entry.label}</span>
                <span className="block text-sm text-ink-muted">
                  {timeFormat.format(new Date(entry.at))} · {entry.byStudent ? "by the student" : "by a counsellor"}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>
      </div>
      <section aria-labelledby="details" className={`${PANEL} p-5 sm:p-6`}>
        <h2 id="details" className={`${SECTION_TITLE} mb-4`}>
          Details
        </h2>
        <ApplicationForm
          key={application.updatedAt.toISOString()}
          countries={countries}
          detailBasePath={listPath}
          thisYear={application.intake.year}
          initial={{
            applicationId: application._id,
            universityName: application.universityName,
            courseName: application.courseName,
            country: application.country,
            intake: application.intake,
            route: application.route,
            deadline: application.deadline,
            status: application.status,
            feePaid: application.feePaid,
            decisionNote: application.decisionNote,
          }}
        />
      </section>
      <DeleteApplicationButton applicationId={application._id} listPath={listPath} />
    </div>
  );
}
