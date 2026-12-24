import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";

import { EmptyState } from "@/components/feedback/empty-state";
import { buttonClassName } from "@/components/ui/button";
import { StatusPill, type StatusTone } from "@/components/ui/status-pill";
import { isWaitingForParent, NeedsApprovalNote } from "@/features/auth/components/needs-approval";
import { INTERNSHIPS_SUMMARY, InternshipCourseCards } from "@/features/content/components/internship-course-cards";
import { DocumentModel } from "@/features/document-vault/server/document.model";
import { formatMoney } from "@/features/payments/money";
import type { SessionUser } from "@/lib/auth/session";
import { op } from "@/lib/db/connect";
import { getServerDeps } from "@/lib/server-deps";
import { formatDate, formatDateTime } from "@/lib/time/format-date";

import { FIELD_KEYS, FIELDS } from "../constants";
import { certificateBlockedReason, weekHeading } from "../progress";
import { isManager, orgOf, programmeEndDate, todayIn } from "../server/access";
import { listCertificatesForManager, listOwnCertificates } from "../server/certificates";
import { listInterns, listOwnEnrolments, reviewQueue, studentEnrolment } from "../server/delivery";
import { listApplicants, listOwnApplications } from "../server/intern-applications";
import { InternApplicationModel, ProgrammeModel, type ProgrammeRecord } from "../server/internship.model";
import { listThread, minorMessages, openReports } from "../server/messages";
import { browseProgrammes, emailMatchesWebsite, getPublicProgramme, hasSafeguarding, listManagedProgrammes, listOrgSupervisors, listPartners } from "../server/programmes";
import {
  AddMemberForm,
  ApplyForm,
  CheckInForm,
  CloseReportForm,
  EnrolmentChangeForm,
  EvaluationForm,
  IssueCertificateButton,
  MessageForm,
  OfferActions,
  PartnerReviewButtons,
  ProgrammeStatusButtons,
  RateInternForm,
  SubmissionFileButton,
  RateProgrammeForm,
  RegisterPartnerForm,
  ReportMessageButton,
  ReviewForm,
  RevokeCertificateForm,
  SafeguardingButton,
  SubmitWorkForm,
} from "./internship-forms";
import { ApplicantCard } from "./applicant-card";
import { ProgrammeForm } from "./programme-form";

const now = () => getServerDeps().clock.now();
const STATUS = (value: string) => value.replace(/_/g, " ");
/** Status as a capitalised word for pills ("Active", "Revision requested"). */
const STATUS_WORD = (value: string) => { const text = STATUS(value); return text.charAt(0).toUpperCase() + text.slice(1); };
const CARD = "rounded-card border border-line bg-surface p-4";
/** Pill colours for the enrolled view; the status word is always shown with them. */
const ENROLMENT_TONES: Partial<Record<string, StatusTone>> = { enrolled: "neutral", active: "success", completed: "success", incomplete: "danger", withdrawn: "neutral" };
const SUBMISSION_TONES: Partial<Record<string, StatusTone>> = { submitted: "warning", accepted: "success", revision_requested: "danger", rejected: "danger" };
const PROGRAMME_TONES: Partial<Record<string, StatusTone>> = { published: "success", in_progress: "success", completed: "success", cancelled: "danger" };

async function ownFiles(userId: string, typeKey: string): Promise<{ id: string; label: string }[]> {
  const documents = await DocumentModel.find({ ownerId: userId, typeKey, latestVersion: op({ $gte: 1 }) }).sort({ slot: 1 }).lean();
  return documents.map((document) => ({ id: document._id, label: `${typeKey === "cv" ? "CV" : "File"} ${document.slot} (version ${document.latestVersion})` }));
}

/** A titled part of one card (e.g. an intern's Evaluation), one level below the page sections. */
function CardSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-t border-line pt-4">
      <h4 id={id} className="text-sm font-bold tracking-wide text-brand uppercase">
        {title}
      </h4>
      {children}
    </section>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

// ─── Students ──────────────────────────────────────────────────────────────

type BrowseProps = { programmes: Awaited<ReturnType<typeof browseProgrammes>>; anyOpen: boolean; field?: string; maxWeeks?: number };

/** Open programmes with their filters. With none open at all, our own virtual internships instead (owner, 24 Dec 2026). */
export function BrowseProgrammes({ programmes, anyOpen, field, maxWeeks }: BrowseProps) {
  if (!anyOpen) {
    return (
      <Section id="browse" title="Virtual internships">
        <p className="text-ink-muted">{INTERNSHIPS_SUMMARY}</p>
        <InternshipCourseCards />
      </Section>
    );
  }
  return (
    <Section id="browse" title="Open programmes">
      <form className="flex flex-wrap items-end gap-3 text-sm" method="get">
        <label className="flex flex-col gap-1 font-semibold">
          Field
          <select name="field" defaultValue={field ?? ""} className="min-h-11 rounded-lg border border-line-strong bg-surface px-3">
            <option value="">Any</option>
            {FIELD_KEYS.map((key) => (
              <option key={key} value={key}>
                {FIELDS[key]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Up to
          <select name="maxWeeks" defaultValue={maxWeeks ? String(maxWeeks) : ""} className="min-h-11 rounded-lg border border-line-strong bg-surface px-3">
            <option value="">Any length</option>
            {[4, 6, 8, 12].map((weeks) => (
              <option key={weeks} value={weeks}>
                {weeks} weeks
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="min-h-11 rounded-lg border border-line-strong px-4 font-semibold">
          Filter
        </button>
      </form>
      {programmes.length === 0 ? <EmptyState title="No open programmes" description="New programmes are added as partners join. Check back soon." /> : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {programmes.map((programme) => (
          <li key={programme.id} className={CARD}>
            <Link href={`/internships/${programme.id}`} className="font-semibold underline">
              {programme.title}
            </Link>
            <p className="text-sm text-ink-muted">
              {programme.partnerName} · {programme.fieldLabel} · {programme.durationWeeks} weeks · {programme.weeklyHours} h/week
            </p>
            <p className="text-sm">
              Starts {formatDate(programme.startDate)} · apply by {formatDate(programme.deadline)} · {programme.fee ? formatMoney(programme.fee.amountMinor, programme.fee.currency) : "Free"}
              {programme.rating !== null ? ` · ★ ${programme.rating}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export async function StudentInternshipsHome({ user, filter }: { user: SessionUser; filter: { field?: string; maxWeeks?: string } }) {
  const field = FIELD_KEYS.find((key) => key === filter.field);
  const maxWeeks = filter.maxWeeks && /^\d{1,2}$/.test(filter.maxWeeks) ? Number(filter.maxWeeks) : undefined;
  const [programmes, applications, enrolments, certificates] = await Promise.all([
    browseProgrammes({ field, maxWeeks }, now()),
    listOwnApplications(user.id),
    listOwnEnrolments(user.id),
    listOwnCertificates(user, getServerDeps().env),
  ]);
  // An empty filtered list doesn't mean nothing is open.
  const anyOpen = programmes.length > 0 || ((field || maxWeeks) !== undefined && (await browseProgrammes({}, now())).length > 0);
  return (
    <div className="mt-6 flex flex-col gap-10">
      {enrolments.length > 0 ? (
        <Section id="mine" title="My internships">
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {enrolments.map((enrolment) => (
              <li key={enrolment.id} className="flex flex-wrap justify-between gap-2 px-4 py-3">
                <Link href={`/internships/enrolments/${enrolment.id}`} className="font-semibold underline">
                  {enrolment.programmeTitle}
                </Link>
                <span className="text-sm text-ink-muted">{STATUS(enrolment.status)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {certificates.length > 0 ? (
        <Section id="certificates" title="Certificates">
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {certificates.map((certificate) => (
              <li key={certificate.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <span>
                  <span className="block font-semibold">{certificate.programme}</span>
                  <span className="block text-sm text-ink-muted">
                    {certificate.partner} · ID {certificate.code} · {certificate.status}
                  </span>
                </span>
                <span className="flex gap-3 text-sm">
                  <a href={`/api/v1/certificates?certificateId=${certificate.id}`} className="underline">
                    Download PDF
                  </a>
                  <Link href={certificate.verifyPath} className="underline">
                    Verification page
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {applications.length > 0 ? (
        <Section id="applications" title="My applications">
          <ul className="divide-y divide-line rounded-card border border-line bg-surface">
            {applications.map((application) => (
              <li key={application.id} className="flex flex-wrap justify-between gap-2 px-4 py-3">
                <Link href={`/internships/applications/${application.id}`} className="font-semibold underline">
                  {application.programmeTitle}
                </Link>
                <span className="text-sm text-ink-muted">{application.status === "offered" ? "Offer waiting for you" : STATUS(application.status)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <BrowseProgrammes programmes={programmes} anyOpen={anyOpen} field={field} maxWeeks={maxWeeks} />
    </div>
  );
}

export async function StudentProgramme({ user, programmeId }: { user: SessionUser; programmeId: string }) {
  const programme = await getPublicProgramme(programmeId);
  if (!programme) notFound();
  const [applied, cvs] = await Promise.all([InternApplicationModel.exists({ programmeId, studentId: user.id }), ownFiles(user.id, "cv")]);
  return (
    <div className="mt-6 flex flex-col gap-8">
      <div className={CARD}>
        <p className="text-sm text-ink-muted">
          {programme.partnerName} · {programme.fieldLabel}
        </p>
        <p className="mt-2 whitespace-pre-line">{programme.description}</p>
        <dl className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
          <div>Dates: {formatDate(programme.startDate)} to {formatDate(programme.endDate)}</div>
          <div>Time: {programme.weeklyHours} hours a week for {programme.durationWeeks} weeks</div>
          <div>Seats left: {programme.seatsLeft}</div>
          <div>Fee: {programme.fee ? formatMoney(programme.fee.amountMinor, programme.fee.currency) : "Free"}</div>
          {programme.eligibility.minAge ? <div>Minimum age: {programme.eligibility.minAge}</div> : null}
          {programme.rating !== null ? <div>Rating: ★ {programme.rating}</div> : null}
        </dl>
      </div>
      <Section id="outcomes" title="What you'll learn">
        <ul className="list-disc pl-5">
          {programme.outcomes.map((outcome) => (
            <li key={outcome}>{outcome}</li>
          ))}
        </ul>
      </Section>
      <Section id="plan" title="Plan">
        <ol className="flex flex-col gap-2">
          {programme.milestones.map((milestone) => (
            <li key={`${milestone.week}-${milestone.title}`}>
              <span className="font-semibold">{weekHeading(milestone.week, milestone.title)}</span>
              <ul className="list-disc pl-5 text-sm text-ink-muted">
                {milestone.tasks.map((task) => (
                  <li key={task.title}>
                    {task.title} (due {formatDate(task.dueDate)})
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </Section>
      <Section id="apply" title="Apply">
        {applied ? (
          <p>You&apos;ve applied. Follow it under <Link href="/internships" className="underline">My applications</Link>.</p>
        ) : isWaitingForParent(user.status) ? (
          <div className="flex flex-col gap-1">
            <p>Once a parent or guardian approves your account, you can apply here.</p>
            <NeedsApprovalNote id="apply-approval" />
          </div>
        ) : (
          <ApplyForm programmeId={programme.id} questions={programme.screeningQuestions} cvOptions={cvs} />
        )}
      </Section>
    </div>
  );
}

export async function StudentApplication({ user, applicationId }: { user: SessionUser; applicationId: string }) {
  const application = (await listOwnApplications(user.id)).find((candidate) => candidate.id === applicationId);
  if (!application) notFound();
  const current = now();
  const offerOpen = application.status === "offered" && application.offerExpiresAt !== null && new Date(application.offerExpiresAt).getTime() > current.getTime();
  return (
    <div className={`mt-6 flex flex-col gap-4 ${CARD}`}>
      <p className="font-semibold">{application.programmeTitle}</p>
      <p>Status: {STATUS(application.status)}</p>
      {offerOpen ? (
        <p>
          You have an offer. Reply by {formatDateTime(application.offerExpiresAt)} (Pakistan time).
          {application.fee ? ` Accepting takes you to payment (${formatMoney(application.fee.amountMinor, application.fee.currency)}); your place is confirmed once it's paid.` : ""}
        </p>
      ) : null}
      {application.status === "waitlisted" ? <p>All places are taken for now. You&apos;re on the waiting list.</p> : null}
      <OfferActions applicationId={application.id} canAccept={offerOpen} canWithdraw={["submitted", "shortlisted", "interview", "offered", "accepted", "waitlisted"].includes(application.status)} />
    </div>
  );
}

async function Thread({ user, programmeId, threadKey, canPost, title, level = 2 }: { user: SessionUser; programmeId: string; threadKey: string; canPost: boolean; title: string; level?: 2 | 3 }) {
  const messages = (await listThread(user, programmeId, threadKey)) ?? [];
  const Wrapper = level === 3 ? CardSection : Section;
  return (
    <Wrapper id={`thread-${threadKey}`} title={title}>
      {messages.length === 0 ? <p className="text-sm text-ink-muted">No messages yet.</p> : null}
      <ul className="flex flex-col gap-2">
        {messages.map((message) => (
          <li key={message.id} className={`rounded-lg p-3 text-sm ${message.mine ? "bg-brand-soft" : "bg-surface border border-line"}`}>
            <span className="block font-semibold">
              {message.authorName} <span className="font-normal text-ink-muted">· {formatDateTime(message.createdAt)}</span>
            </span>
            <span className="block whitespace-pre-line">{message.text}</span>
            {!message.mine ? <ReportMessageButton messageId={message.id} /> : null}
          </li>
        ))}
      </ul>
      {canPost ? <MessageForm programmeId={programmeId} threadKey={threadKey} /> : null}
    </Wrapper>
  );
}

export async function StudentEnrolment({ user, enrolmentId }: { user: SessionUser; enrolmentId: string }) {
  const view = await studentEnrolment(user, enrolmentId, now());
  if (!view) notFound();
  const files = await ownFiles(user.id, "internship-submission");
  const live = ["enrolled", "active"].includes(view.enrolment.status);
  const { progress } = view;
  return (
    <div className="mt-6 flex flex-col gap-8">
      <section aria-label="Programme" className="flex flex-col gap-2 rounded-[22px] bg-brand p-5 text-white sm:p-6">
        <StatusPill tone={ENROLMENT_TONES[view.enrolment.status] ?? "neutral"} className="self-start">
          {STATUS_WORD(view.enrolment.status)}
        </StatusPill>
        <p className="text-xl font-extrabold sm:text-2xl">{view.programme.title}</p>
        <p className="text-sm text-on-brand-muted">
          {FIELDS[view.programme.field]} · {formatDate(view.programme.startDate)} to {formatDate(view.endDate)} · {view.programme.weeklyHours} hours a week
        </p>
      </section>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Tasks accepted", value: `${progress.acceptedRequired} of ${progress.requiredTasks}`, note: null },
          { label: "Attendance", value: `${progress.attendancePercent}%`, note: `${view.programme.attendancePercent}% needed` },
          { label: "On time", value: `${progress.onTimePercent}%`, note: null },
          { label: "Status", value: STATUS_WORD(view.enrolment.status), note: null },
        ].map((tile) => (
          <div key={tile.label} className="rounded-[18px] border border-line bg-surface px-4 py-3">
            <dt className="text-sm font-bold text-ink-muted">{tile.label}</dt>
            <dd className="text-xl font-extrabold text-brand">{tile.value}</dd>
            {tile.note ? <dd className="text-xs text-ink-muted">{tile.note}</dd> : null}
          </div>
        ))}
      </dl>
      {progress.atRisk ? (
        <p role="status" className="rounded-[18px] border border-danger/40 bg-danger-soft px-4 py-3 font-semibold text-danger">
          You&apos;re falling behind. Talk to your supervisor this week.
        </p>
      ) : null}
      <p>
        <Link href={`/internships/lab/${view.programme._id}`} className={buttonClassName({ variant: "secondary" })}>
          Learning space and live sessions
        </Link>
      </p>
      <Section id="tasks" title="Tasks">
        <ul className="flex flex-col gap-3">
          {view.tasks.map((task) => (
            <li key={task.key} className={CARD}>
              <p className="font-semibold">
                {task.title} <span className="font-normal text-ink-muted">· {task.milestone} · due {formatDate(task.dueDate)}{task.required ? "" : " · optional"}</span>
              </p>
              {task.description ? <p className="mt-1 whitespace-pre-line text-sm">{task.description}</p> : null}
              {task.submission ? (
                <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <StatusPill tone={SUBMISSION_TONES[task.submission.status] ?? "neutral"}>{STATUS_WORD(task.submission.status)}</StatusPill>
                  {task.submission.late ? " · late" : ""}
                  {task.submission.review ? ` · ${task.submission.review.score !== null ? `${task.submission.review.score}/100 · ` : ""}${task.submission.review.feedback}` : ""}
                </p>
              ) : null}
              {live && (!task.submission || task.submission.status === "revision_requested") ? (
                <div className="mt-3">
                  <SubmitWorkForm enrolmentId={view.enrolment._id} taskKey={task.key} deliverable={task.deliverable} fileOptions={files} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Section>
      <Thread user={user} programmeId={view.programme._id} threadKey="announce" canPost={false} title="Announcements" />
      <div className="flex flex-col gap-2">
        <Thread user={user} programmeId={view.programme._id} threadKey={view.enrolment._id} canPost={live} title="Messages with your supervisor" />
        {/* Accurate: the partner's staff and programme managers can read this thread (threadAccess). */}
        <p className="text-sm text-ink-muted">Keep contact here. Programme managers can see these messages.</p>
      </div>
      {["completed", "incomplete"].includes(view.enrolment.status) ? (
        <Section id="rate" title="Rate the programme">
          <RateProgrammeForm enrolmentId={view.enrolment._id} />
        </Section>
      ) : null}
    </div>
  );
}

// ─── Partners and programme managers ───────────────────────────────────────

const ORG_TONES: Partial<Record<string, StatusTone>> = { approved: "success", applied: "warning", under_review: "warning", rejected: "danger", suspended: "danger" };

function dateOnly(value: Date): string {
  return formatDate(value);
}

export async function PartnerHome({ user }: { user: SessionUser }) {
  const org = await orgOf(user);
  if (!org) {
    return (
      <div className={`${CARD} mt-6 flex flex-col gap-4 sm:p-6`}>
        <p>Register your organisation to offer virtual internships. We verify every partner (website, email domain and a short video call) before programmes go live.</p>
        <RegisterPartnerForm />
      </div>
    );
  }
  const safeguarded = hasSafeguarding(org, user.id);
  const supervisors = await listOrgSupervisors(org);
  return (
    <div className="mt-6 flex flex-col gap-6">
      <div className={`${CARD} sm:p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-brand">{org.legalName}</h2>
            <p className="text-sm break-words text-ink-muted">
              {org.website} · {org.memberIds.length} member{org.memberIds.length === 1 ? "" : "s"}
            </p>
          </div>
          <StatusPill tone={ORG_TONES[org.status] ?? "neutral"}>{STATUS_WORD(org.status)}</StatusPill>
        </div>
        {org.status !== "approved" ? <p className="mt-3 text-sm">You can prepare programmes now. They go live after we approve your organisation.</p> : null}
      </div>
      <section aria-labelledby="agreements" className={`${CARD} sm:p-5`}>
        <h2 id="agreements" className="text-lg font-bold text-brand">
          Agreements
        </h2>
        <ol className="mt-3 flex flex-col divide-y divide-line">
          <li className="flex flex-wrap items-start justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-semibold">Partner agreement</p>
              <p className="text-sm text-ink-muted">{org.agreement ? `Accepted for your organisation on ${dateOnly(org.agreement.acceptedAt)}.` : "No acceptance on file."}</p>
            </div>
            <StatusPill tone={org.agreement ? "success" : "warning"}>{org.agreement ? "Accepted" : "Not accepted"}</StatusPill>
          </li>
          <li id="safeguarding" className="flex flex-col gap-3 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="font-semibold">Safeguarding code</p>
              <StatusPill tone={safeguarded ? "success" : "warning"}>{safeguarded ? "Accepted" : "Not accepted yet"}</StatusPill>
            </div>
            {safeguarded ? (
              <p className="text-sm">You&apos;ve accepted the safeguarding code. Messages with interns under 18 are visible to Admission Architect&apos;s programme managers, and personal phone numbers or emails can&apos;t be shared with them.</p>
            ) : (
              <>
                <p className="text-sm">Before working with interns under 18, accept the code: keep all contact on the platform, never ask for or share personal phone numbers, emails or social media, and report any concern to the programme manager.</p>
                <SafeguardingButton />
              </>
            )}
          </li>
        </ol>
      </section>
      <section aria-labelledby="members" className={`${CARD} sm:p-5`}>
        <h2 id="members" className="mb-3 text-lg font-bold text-brand">
          Supervisors
        </h2>
        {/* QA #40: who is in the organisation now, with their role and safeguarding status. */}
        {supervisors.length > 0 ? (
          <ul className="mb-4 flex flex-col divide-y divide-line">
            {supervisors.map((supervisor) => (
              <li key={supervisor.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold break-words">
                    {supervisor.name}
                    {supervisor.id === user.id ? " (you)" : ""}
                  </p>
                  <p className="text-sm text-ink-muted">{supervisor.role === "lead" ? "Organisation lead" : "Supervisor"}</p>
                </div>
                <StatusPill tone={supervisor.safeguarded ? "success" : "warning"}>{supervisor.safeguarded ? "Safeguarding accepted" : "Safeguarding not accepted yet"}</StatusPill>
              </li>
            ))}
          </ul>
        ) : null}
        <AddMemberForm orgId={org._id} />
      </section>
    </div>
  );
}

export async function ManagedProgrammes({ user, basePath }: { user: SessionUser; basePath: string }) {
  const programmes = await listManagedProgrammes(user);
  const org = isManager(user) ? null : await orgOf(user);
  return (
    <div className="mt-6 flex flex-col gap-8">
      {programmes.length === 0 ? <EmptyState title="No programmes yet" description="Create a draft below." /> : null}
      {programmes.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {programmes.map((programme) => (
            <li key={programme._id}>
              <Link href={`${basePath}/${programme._id}`} className={`${CARD} flex min-h-11 flex-wrap items-center justify-between gap-3 no-underline hover:border-brand`}>
                <span className="min-w-0">
                  <span className="block font-bold text-brand underline">{programme.title}</span>
                  <span className="block text-sm text-ink-muted">
                    {programme.partnerName} · {programme.seatsTaken} of {programme.seats} seats taken
                  </span>
                </span>
                <StatusPill tone={PROGRAMME_TONES[programme.status] ?? "neutral"}>{STATUS_WORD(programme.status)}</StatusPill>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {org || isManager(user) ? (
        isManager(user) ? (
          <p className="text-sm text-ink-muted">Partners create programmes; programme managers review, publish and run them here.</p>
        ) : (
          <section aria-labelledby="new-programme" className={`${CARD} sm:p-5`}>
            <h2 id="new-programme" className="mb-3 text-lg font-bold text-brand">
              New programme
            </h2>
            <ProgrammeForm detailBasePath={basePath} />
          </section>
        )
      ) : (
        <p>Register your organisation on the dashboard first.</p>
      )}
    </div>
  );
}

function formValues(programme: ProgrammeRecord) {
  return {
    programmeId: programme._id,
    title: programme.title,
    field: programme.field,
    description: programme.description,
    outcomes: programme.outcomes,
    eligibility: programme.eligibility,
    weeklyHours: programme.weeklyHours,
    durationWeeks: programme.durationWeeks,
    seats: programme.seats,
    startDate: programme.startDate,
    deadline: programme.deadline,
    fee: programme.fee,
    attendancePercent: programme.attendancePercent,
    milestones: programme.milestones.map((milestone) => ({ ...milestone, tasks: milestone.tasks.map((task) => ({ ...task })) })),
    screeningQuestions: programme.screeningQuestions,
  };
}

/** One programme for its partner or a programme manager: status, applicants, interns, attendance, announcements. */
export async function ManagedProgramme({ user, programmeId, basePath }: { user: SessionUser; programmeId: string; basePath: string }) {
  if (!/^[\w-]{1,64}$/.test(programmeId)) notFound();
  const programme = await ProgrammeModel.findById(programmeId).lean<ProgrammeRecord>();
  const [applicants, interns] = await Promise.all([listApplicants(user, programmeId, now()), listInterns(user, programmeId, now())]);
  if (!programme || !applicants || !interns) notFound();
  const manager = isManager(user);
  const editable = (manager ? ["draft", "in_review", "published"] : ["draft", "in_review"]).includes(programme.status);
  const live = interns.filter((intern) => ["enrolled", "active"].includes(intern.status));
  const endDate = programmeEndDate(programme);
  const today = todayIn(now());
  const chips = [
    { href: "#applicants", label: `Applicants (${applicants.length})` },
    { href: "#interns", label: `Interns (${interns.length})` },
    ...(live.length > 0 ? [{ href: "#attendance", label: "Attendance" }] : []),
    { href: "#thread-announce", label: "Announcements" },
  ];
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <nav aria-label="Breadcrumb" className="text-sm">
          <Link href={basePath} className="inline-flex min-h-11 items-center font-semibold text-link underline">
            Programmes
          </Link>
          <span aria-hidden="true" className="mx-2 text-ink-muted">/</span>
          <span className="text-ink-muted">{programme.title}</span>
        </nav>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-[1.75rem] leading-tight font-extrabold tracking-[-0.02em] text-brand sm:text-[2.125rem]">{programme.title}</h1>
            <p className="mt-2 text-sm text-ink-muted">
              {FIELDS[programme.field as keyof typeof FIELDS] ?? programme.field} · {programme.durationWeeks} weeks · starts {formatDate(programme.startDate)} · {programme.seatsTaken} of {programme.seats} seats taken
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={PROGRAMME_TONES[programme.status] ?? "neutral"}>{STATUS_WORD(programme.status)}</StatusPill>
            {editable ? (
              <a href="#edit" className={buttonClassName({ variant: "secondary" })}>
                Edit programme
              </a>
            ) : null}
          </div>
        </div>
        <div className={`${CARD} flex flex-col gap-3`}>
          <ProgrammeStatusButtons programmeId={programme._id} status={programme.status} isManager={manager} />
          <Link href={`${basePath}/${programme._id}/lab`} className={`${buttonClassName({ variant: "secondary" })} self-start`}>
            Learning space and live sessions
          </Link>
        </div>
        <nav aria-label="On this page">
          <ul className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <li key={chip.href}>
                <a href={chip.href} className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand no-underline hover:bg-canvas">
                  {chip.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <Section id="applicants" title={`Applicants (${applicants.length})`}>
        {applicants.length === 0 ? <p className="text-sm text-ink-muted">No applications yet.</p> : null}
        <ul className="flex flex-col gap-3">
          {applicants.map((applicant) => (
            <ApplicantCard key={applicant.id} applicant={applicant} questions={programme.screeningQuestions} />
          ))}
        </ul>
      </Section>
      <Section id="interns" title={`Interns (${interns.length})`}>
        {interns.length === 0 ? <p className="text-sm text-ink-muted">No interns yet.</p> : null}
        <ul className="flex flex-col gap-3">
          {interns.map((intern) => (
            <li key={intern.enrolmentId} className={`${CARD} flex flex-col gap-4`}>
              <div>
                <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-ink">
                  {intern.studentName}
                  <StatusPill tone={ENROLMENT_TONES[intern.status] ?? "neutral"}>{STATUS_WORD(intern.status)}</StatusPill>
                  {intern.progress.atRisk ? <StatusPill tone="danger">At risk</StatusPill> : null}
                </h3>
                <p className="mt-1 text-sm">
                  Tasks {intern.progress.acceptedRequired}/{intern.progress.requiredTasks} · attendance {intern.progress.attendancePercent}% · on time {intern.progress.onTimePercent}% · {intern.progress.eligible ? "eligible" : "not eligible yet"} · {intern.hasEvaluation ? "evaluated" : "no evaluation yet"}
                </p>
              </div>
              {["enrolled", "active", "incomplete"].includes(intern.status) ? (
                <>
                  <CardSection id={`evaluation-${intern.enrolmentId}`} title="Evaluation">
                    {intern.hasEvaluation ? (
                      <p className="text-sm text-ink-muted">Evaluation saved.</p>
                    ) : intern.status !== "incomplete" ? (
                      <EvaluationForm enrolmentId={intern.enrolmentId} />
                    ) : (
                      <p className="text-sm text-ink-muted">No evaluation for an incomplete internship.</p>
                    )}
                  </CardSection>
                  <CardSection id={`certificate-${intern.enrolmentId}`} title="Certificate">
                    <IssueCertificateButton
                      enrolmentId={intern.enrolmentId}
                      canOverride={user.permissions.has("certificate:revoke")}
                      blockedReason={certificateBlockedReason({ eligible: intern.progress.eligible, hasEvaluation: intern.hasEvaluation, endDate, today, endDateLabel: formatDate(endDate) })}
                    />
                    {manager && intern.status !== "incomplete" ? <EnrolmentChangeForm enrolmentId={intern.enrolmentId} /> : null}
                  </CardSection>
                </>
              ) : null}
              <CardSection id={`rating-${intern.enrolmentId}`} title="Quick rating">
                <RateInternForm enrolmentId={intern.enrolmentId} />
              </CardSection>
              <Thread user={user} programmeId={programme._id} threadKey={intern.enrolmentId} canPost title="Messages" level={3} />
            </li>
          ))}
        </ul>
      </Section>
      {live.length > 0 ? (
        <Section id="attendance" title="Record a check-in">
          <CheckInForm programmeId={programme._id} interns={live.map((intern) => ({ id: intern.studentId, name: intern.studentName }))} />
        </Section>
      ) : null}
      <Thread user={user} programmeId={programme._id} threadKey="announce" canPost title="Announcements" />
      {editable ? (
        <Section id="edit" title="Edit programme">
          <ProgrammeForm key={programme.updatedAt.toISOString()} initial={formValues(programme)} detailBasePath={basePath} />
        </Section>
      ) : null}
    </div>
  );
}

export async function ReviewQueue({ user }: { user: SessionUser }) {
  const queue = await reviewQueue(user);
  if (queue.length === 0) return <EmptyState title="Nothing to review" description="New submissions appear here." />;
  const maxRevisions = 2;
  return (
    <ul className="mt-6 flex flex-col gap-4">
      {queue.map((submission) => {
        const latest = submission.attempts.at(-1);
        return (
          <li key={submission._id} className={`${CARD} sm:p-5`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-bold text-brand">{submission.taskTitle}</h2>
                <p className="text-sm text-ink-muted">
                  {submission.studentName} · {submission.programmeTitle}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <StatusPill tone={SUBMISSION_TONES[submission.status] ?? "neutral"}>{STATUS_WORD(submission.status)}</StatusPill>
                <StatusPill tone={submission.late ? "danger" : "success"}>{submission.late ? "Late" : "On time"}</StatusPill>
              </div>
            </div>
            <p className="mt-2 text-sm text-ink-muted">
              Revisions used: {submission.revisions} of {maxRevisions}
            </p>
            {latest?.url ? (
              <p className="mt-3 text-sm break-all">
                <a href={latest.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-link underline">
                  {latest.url}
                </a>
              </p>
            ) : null}
            {latest?.text ? <p className="mt-3 rounded-control bg-canvas p-3 text-sm whitespace-pre-line">{latest.text}</p> : null}
            {latest?.documentId ? (
              <div className="mt-3">
                <SubmissionFileButton submissionId={submission._id} />
              </div>
            ) : null}
            <div className="mt-4 border-t border-line pt-4">
              <ReviewForm submissionId={submission._id} canRevise={submission.revisions < maxRevisions} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export async function AdminInternships({ user }: { user: SessionUser }) {
  const [partners, reports, minors, certificates] = await Promise.all([listPartners(), openReports(), minorMessages(50), listCertificatesForManager()]);
  return (
    <div className="mt-6 flex flex-col gap-10">
      <p className="flex flex-wrap gap-2">
        <Link href="/admin/internships/programmes" className={buttonClassName({ variant: "secondary" })}>
          All programmes
        </Link>
        <Link href="/admin/internships/reviews" className={buttonClassName({ variant: "secondary" })}>
          Work waiting for review
        </Link>
      </p>
      <Section id="partners" title="Partners">
        {partners.length === 0 ? <p className="text-sm text-ink-muted">No partner has registered yet.</p> : null}
        <ul className="flex flex-col gap-3">
          {partners.map((partner) => {
            const matches = emailMatchesWebsite(partner.contactEmail, partner.website);
            return (
              <li key={partner._id} className={CARD}>
                <p className="flex flex-wrap items-center gap-2 font-bold text-brand">
                  {partner.legalName}
                  <StatusPill tone={ORG_TONES[partner.status] ?? "neutral"}>{STATUS_WORD(partner.status)}</StatusPill>
                </p>
                <p className="text-sm break-words">
                  <a href={partner.website} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-link underline">
                    {partner.website}
                  </a>{" "}
                  · {partner.contactName} &lt;{partner.contactEmail}&gt; · reg. {partner.registrationNumber} · {partner.country}
                </p>
                {!matches ? <p className="text-sm font-semibold text-danger">The contact email doesn&apos;t match the website&apos;s domain.</p> : null}
                {partner.domainOverrideReason ? <p className="text-sm text-ink-muted">Override: {partner.domainOverrideReason}</p> : null}
                <div className="mt-3">
                  <PartnerReviewButtons orgId={partner._id} status={partner.status} domainMatches={matches} />
                </div>
              </li>
            );
          })}
        </ul>
      </Section>
      <Section id="reports" title={`Reported messages (${reports.length})`}>
        {reports.length === 0 ? <p className="text-sm text-ink-muted">None.</p> : null}
        <ul className="flex flex-col gap-3">
          {reports.map((report) => (
            <li key={report._id} className={CARD}>
              <p className="text-sm text-ink-muted">Reason: {report.reason}</p>
              <p className="mt-1 whitespace-pre-line">{report.messageCopy.text}</p>
              <div className="mt-3">
                <CloseReportForm reportId={report._id} />
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section id="minors" title="Messages with interns under 18 (latest 50)">
        {minors.length === 0 ? <p className="text-sm text-ink-muted">None.</p> : null}
        <ul className="flex flex-col gap-2 text-sm">
          {minors.map((message) => (
            <li key={message._id} className="rounded-lg border border-line bg-surface p-3">
              <span className="block text-ink-muted">
                {message.authorName} ({message.authorRole}) · {message.programmeTitle} · {formatDateTime(message.createdAt)}
              </span>
              <span className="block whitespace-pre-line">{message.text}</span>
            </li>
          ))}
        </ul>
      </Section>
      <Section id="certificates" title="Certificates">
        {certificates.length === 0 ? <p className="text-sm text-ink-muted">None yet.</p> : null}
        <ul className="flex flex-col gap-3">
          {certificates.map((certificate) => (
            <li key={certificate._id} className={CARD}>
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                {certificate.studentName} · {certificate.programmeTitle}
                <StatusPill tone={certificate.status === "valid" ? "success" : "danger"}>{STATUS_WORD(certificate.status)}</StatusPill>
              </p>
              {certificate.override ? <p className="text-sm text-danger">Issued with an override: {certificate.override.reason}</p> : null}
              {certificate.status === "valid" && user.permissions.has("certificate:revoke") ? (
                <div className="mt-2">
                  <RevokeCertificateForm certificateId={certificate._id} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

