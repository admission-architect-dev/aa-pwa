import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { getSetting } from "@/features/settings/server/settings";
import { COUNTRY_NAMES, MONTHS } from "@/features/university-finder/constants/university.constants";
import type { SessionUser } from "@/lib/auth/session";
import { getServerDeps } from "@/lib/server-deps";

import { ROUTE_LABELS } from "../constants";
import { canManageApplications, getApplication, hasCalendarFeed, listApplications } from "../server/applications";
import { ApplicationForm, ApproveItemButton, CalendarFeedControls, DeleteApplicationButton } from "./application-forms";

const CHECK_LABELS = { missing: "Missing", uploaded: "Uploaded, waiting for approval", approved: "Approved by counsellor" } as const;

function deadlineText(deadline: string | null, daysLeft: number | null, flagged: boolean): string {
  if (!deadline) return "No deadline set";
  if (flagged) return `${deadline} (entered after it passed)`;
  if (daysLeft !== null && daysLeft < 0) return `${deadline} (passed)`;
  return daysLeft === null ? deadline : `${deadline} · ${daysLeft === 0 ? "today" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`}`;
}

/**
 * The applications for one student, with the add form. Students see their own;
 * counsellors pass `studentId` (the caller has checked access).
 */
export async function ApplicationList({ user, studentId, detailBasePath, showCalendar }: { user: SessionUser; studentId: string; detailBasePath: string; showCalendar: boolean }) {
  if (!/^[\w-]{1,64}$/.test(studentId) || !(await canManageApplications(user, studentId))) notFound();
  const now = getServerDeps().clock.now();
  const [applications, countries, feed] = await Promise.all([listApplications(studentId, now), getSetting("uni.countries"), showCalendar ? hasCalendarFeed(user.id) : Promise.resolve(false)]);
  return (
    <div className="mt-6 flex flex-col gap-10">
      {applications.length === 0 ? (
        <EmptyState title="No applications yet" description="Add each university you apply to, so deadlines and documents are tracked in one place." />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {applications.map((application) => (
            <li key={application.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span>
                <Link href={`${detailBasePath}/${application.id}`} className="font-semibold underline">
                  {application.universityName}
                </Link>
                <span className="block text-sm text-ink-muted">
                  {application.courseName} · {COUNTRY_NAMES[application.country] ?? application.country} · {MONTHS[application.intake.month - 1]} {application.intake.year} · {ROUTE_LABELS[application.route]}
                </span>
              </span>
              <span className="text-right text-sm">
                <span className="block font-semibold">{application.statusLabel}</span>
                <span className="block text-ink-muted">{deadlineText(application.deadline, application.daysLeft, application.deadlineFlagged)}</span>
                {application.checklistTotal > 0 ? (
                  <span className="block text-ink-muted">
                    Documents approved: {application.checklistDone} of {application.checklistTotal}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <section aria-labelledby="add-application">
        <h2 id="add-application" className="mb-3 text-lg font-semibold">
          Add an application
        </h2>
        <ApplicationForm countries={countries} studentId={studentId === user.id ? undefined : studentId} detailBasePath={detailBasePath} thisYear={now.getUTCFullYear()} />
      </section>
      {showCalendar ? (
        <section aria-labelledby="calendar">
          <h2 id="calendar" className="mb-1 text-lg font-semibold">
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
export async function ApplicationDetailView({ user, applicationId, listPath }: { user: SessionUser; applicationId: string; listPath: string }) {
  const detail = await getApplication(user, applicationId);
  if (!detail) notFound();
  const { application, checklist, canApprove } = detail;
  const countries = await getSetting("uni.countries");
  const timeFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });
  return (
    <div className="mt-6 flex flex-col gap-10">
      <p>
        <Link href={listPath} className="text-sm underline">
          ← All applications
        </Link>
      </p>
      <section aria-labelledby="checklist" className="flex flex-col gap-3">
        <h2 id="checklist" className="text-lg font-semibold">
          Document checklist
        </h2>
        {checklist.length === 0 ? <p className="text-ink-muted">No documents are listed for this destination.</p> : null}
        <ul className="divide-y divide-line rounded-card border border-line bg-surface">
          {checklist.map((item) => (
            <li key={`${item.typeKey}-${item.slot}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span>
                <span className="block font-semibold">{item.title}</span>
                <span className={`block text-sm ${item.status === "approved" ? "text-success" : item.status === "missing" ? "text-danger" : "text-ink-muted"}`}>{CHECK_LABELS[item.status]}</span>
              </span>
              {canApprove && item.status !== "missing" ? (
                <ApproveItemButton applicationId={application._id} typeKey={item.typeKey} slot={item.slot} approved={item.status === "approved"} />
              ) : null}
            </li>
          ))}
        </ul>
        {user.id === application.studentId ? (
          <p className="text-sm">
            Upload these in your{" "}
            <Link href="/documents" className="font-semibold text-brand-strong underline">
              document vault
            </Link>
            . Your counsellor approves each one.
          </p>
        ) : null}
      </section>
      <section aria-labelledby="details">
        <h2 id="details" className="mb-3 text-lg font-semibold">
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
      <section aria-labelledby="history">
        <h2 id="history" className="mb-3 text-lg font-semibold">
          Status history
        </h2>
        <ol className="flex flex-col gap-1 text-sm">
          {application.history.map((entry) => (
            <li key={`${entry.at}-${entry.status}`}>
              <span className="font-semibold">{entry.label}</span> · {timeFormat.format(new Date(entry.at))} · {entry.byStudent ? "by the student" : "by a counsellor"}
            </li>
          ))}
        </ol>
      </section>
      <DeleteApplicationButton applicationId={application._id} listPath={listPath} />
    </div>
  );
}
