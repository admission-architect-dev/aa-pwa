import { StatusPill, type StatusTone } from "@/components/ui/status-pill";
import { initialsOf } from "@/features/auth/components/portal-account";

import type { ApplicantView } from "../server/intern-applications";
import { ApplicantActions } from "./internship-forms";

/** Pill colours for an application; the status word is always shown with them. */
const APPLICANT_TONES: Partial<Record<string, StatusTone>> = {
  submitted: "warning",
  waitlisted: "warning",
  offered: "success",
  accepted: "success",
  enrolled: "success",
  rejected: "danger",
};

/** "revision_requested" → "Revision requested". */
export function statusWord(value: string): string {
  const text = value.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function appliedOn(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });
}

/**
 * One applicant (Partner-Programme). Under-18 applicants (or age unknown) never show an email or
 * phone, even if the view carried one: only the safeguarding note (VINT-04, VINT-11, QA #28).
 */
export function ApplicantCard({ applicant, questions }: { applicant: ApplicantView; questions: readonly string[] }) {
  const headingId = `applicant-${applicant.id}`;
  return (
    <li className="rounded-card border border-line bg-surface p-4 sm:p-5" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-start gap-3">
        <span aria-hidden="true" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand">
          {initialsOf(applicant.studentName)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className="font-bold text-brand">
            {applicant.studentName}
          </h3>
          <p className="text-sm text-ink-muted">Applied {appliedOn(applicant.createdAt)}</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {applicant.under18 ? <StatusPill tone="warning">Under 18</StatusPill> : null}
          <StatusPill tone={APPLICANT_TONES[applicant.status] ?? "neutral"}>{statusWord(applicant.status)}</StatusPill>
        </div>
      </div>

      {applicant.under18 ? (
        <p className="mt-3 rounded-control border border-warning/40 bg-warning-soft p-3 text-sm text-ink">
          Safeguarding: this applicant is under 18 (or their age isn&apos;t on file). Their personal email and phone stay private. Keep all contact in Admission Architect messages, where programme managers can see it, and never ask for or share personal numbers, emails or social media.
        </p>
      ) : applicant.email ? (
        <p className="mt-3 text-sm break-words">
          {applicant.email}
          {applicant.phone ? ` · ${applicant.phone}` : ""}
        </p>
      ) : (
        <p className="mt-3 text-sm text-ink-muted">Contact details appear once you make an offer.</p>
      )}

      <p className="mt-3 text-sm whitespace-pre-line">{applicant.statement}</p>
      {applicant.answers.length > 0 ? (
        <dl className="mt-3 flex flex-col gap-2 text-sm">
          {applicant.answers.map((answer, index) => (
            <div key={index}>
              <dt className="font-semibold text-brand">{questions[index]}</dt>
              <dd className="whitespace-pre-line">{answer}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {applicant.cvDocumentId ? <p className="mt-2 text-sm text-ink-muted">CV attached in the student&apos;s vault.</p> : null}
      <div className="mt-4">
        <ApplicantActions applicationId={applicant.id} status={applicant.status} />
      </div>
    </li>
  );
}
