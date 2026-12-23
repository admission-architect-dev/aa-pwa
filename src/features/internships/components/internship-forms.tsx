"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";

import type { Deliverable } from "../constants";
import {
  acceptOffer,
  acceptSafeguarding,
  addPartnerMember,
  applyForInternship,
  cancelProgramme,
  changeEnrolment,
  closeReport,
  completeProgramme,
  getSubmissionFileLink,
  issueCertificate,
  moveApplication,
  postMessage,
  publishProgramme,
  rateIntern,
  rateProgramme,
  recordCheckIn,
  registerPartner,
  reportMessage,
  reviewPartner,
  reviewSubmission,
  revokeCertificate,
  submitEvaluation,
  submitProgramme,
  submitWork,
  withdrawApplication,
} from "../server/actions";

type Alert = { tone: "error" | "success"; text: string } | null;
type Result = { ok: true; data: unknown } | { ok: false; error: { message: string; details: { field?: string; message: string }[] } };

/** Runs an action, shows its error, refreshes the page on success. */
function useRun() {
  const router = useRouter();
  const [alert, setAlert] = useState<Alert>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<Result>, success: string | null = null, after?: (data: unknown) => void) =>
    startTransition(async () => {
      const result = await work();
      if (!result.ok) {
        setErrors(fieldErrors(result.error as never));
        setAlert({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
        return;
      }
      setErrors({});
      setAlert(success ? { tone: "success", text: success } : null);
      if (after) after(result.data);
      else router.refresh();
    });
  return { alert, errors, pending, run, router };
}

function Shell({ alert, children, onSubmit }: { alert: Alert; children: ReactNode; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      {children}
    </form>
  );
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

// ─── Students ──────────────────────────────────────────────────────────────

export function ApplyForm({ programmeId, questions, cvOptions }: { programmeId: string; questions: string[]; cvOptions: { id: string; label: string }[] }) {
  const { alert, errors, pending, run, router } = useRun();
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(
          () => applyForInternship({ programmeId, statement: text(form, "statement"), cvDocumentId: text(form, "cv") || null, answers: questions.map((_, index) => text(form, `answer${index}`)) }),
          null,
          () => router.push("/internships"),
        );
      }}
    >
      <label className={LABEL_CLASS}>
        Your statement (at least 50 characters)
        <textarea name="statement" rows={4} maxLength={3000} className={`${inputClassName(Boolean(errors.statement))} py-2`} />
        {errors.statement ? <span className={ERROR_CLASS}>{errors.statement}</span> : null}
      </label>
      <label className={LABEL_CLASS}>
        CV from your documents <span className="font-normal text-ink-muted">(optional)</span>
        <select name="cv" defaultValue={cvOptions[0]?.id ?? ""} className={inputClassName(Boolean(errors.cvDocumentId))}>
          <option value="">No CV</option>
          {cvOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {questions.map((question, index) => (
        <label key={question} className={LABEL_CLASS}>
          {question}
          <textarea name={`answer${index}`} rows={2} maxLength={2000} className={`${inputClassName()} py-2`} />
        </label>
      ))}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Apply"}
        </Button>
      </div>
    </Shell>
  );
}

export function OfferActions({ applicationId, canAccept, canWithdraw }: { applicationId: string; canAccept: boolean; canWithdraw: boolean }) {
  const { alert, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <div className="flex flex-wrap gap-2">
        {canAccept ? (
          <Button
            type="button"
            disabled={pending}
            onClick={() =>
              run(
                () => acceptOffer({ applicationId }),
                null,
                (data) => {
                  const result = data as { status: string; redirectUrl: string | null };
                  if (result.redirectUrl) window.location.href = result.redirectUrl;
                  else window.location.reload();
                },
              )
            }
          >
            Accept the offer
          </Button>
        ) : null}
        {canWithdraw ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => withdrawApplication({ applicationId }), "Application withdrawn.")}>
            Withdraw
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function SubmitWorkForm({ enrolmentId, taskKey, deliverable, fileOptions }: { enrolmentId: string; taskKey: string; deliverable: Deliverable; fileOptions: { id: string; label: string }[] }) {
  const { alert, errors, pending, run } = useRun();
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(
          () => submitWork({ enrolmentId, taskKey, kind: deliverable, documentId: deliverable === "file" ? text(form, "documentId") || null : null, url: deliverable === "link" ? text(form, "url") : null, text: deliverable === "text" ? text(form, "text") : null }),
          "Submitted.",
        );
      }}
    >
      {deliverable === "file" ? (
        <label className={LABEL_CLASS}>
          File from your documents (upload it under Internship Submission first)
          <select name="documentId" defaultValue={fileOptions[0]?.id ?? ""} className={inputClassName(Boolean(errors.documentId))}>
            {fileOptions.length === 0 ? <option value="">No files uploaded yet</option> : null}
            {fileOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          {errors.documentId ? <span className={ERROR_CLASS}>{errors.documentId}</span> : null}
        </label>
      ) : deliverable === "link" ? (
        <label className={LABEL_CLASS}>
          Link (https://)
          <input name="url" type="url" className={inputClassName(Boolean(errors.url))} />
          {errors.url ? <span className={ERROR_CLASS}>{errors.url}</span> : null}
        </label>
      ) : (
        <label className={LABEL_CLASS}>
          Your answer
          <textarea name="text" rows={5} maxLength={20_000} className={`${inputClassName(Boolean(errors.text))} py-2`} />
          {errors.text ? <span className={ERROR_CLASS}>{errors.text}</span> : null}
        </label>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Submit"}
        </Button>
      </div>
    </Shell>
  );
}

export function MessageForm({ programmeId, threadKey, label = "Message" }: { programmeId: string; threadKey: string; label?: string }) {
  const { alert, errors, pending, run } = useRun();
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        const element = event.currentTarget;
        const form = new FormData(element);
        run(() => postMessage({ programmeId, threadKey, text: text(form, "text") }), null);
        element.reset();
      }}
    >
      <label className={LABEL_CLASS}>
        {label}
        <textarea name="text" rows={3} maxLength={5000} className={`${inputClassName(Boolean(errors.text))} py-2`} />
        {errors.text ? <span className={ERROR_CLASS}>{errors.text}</span> : null}
      </label>
      <div>
        <Button type="submit" disabled={pending}>
          Send
        </Button>
      </div>
    </Shell>
  );
}

export function ReportMessageButton({ messageId }: { messageId: string }) {
  const { alert, pending, run } = useRun();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" className="text-xs text-ink-muted underline" onClick={() => setOpen(true)}>
        Report
      </button>
    );
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        run(() => reportMessage({ messageId, reason: text(new FormData(event.currentTarget), "reason") }), "Reported. A programme manager will look at it.");
      }}
    >
      <label className={LABEL_CLASS}>
        What&apos;s wrong?
        <input name="reason" maxLength={1000} className={inputClassName()} />
      </label>
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>
          Send report
        </Button>
      </div>
    </Shell>
  );
}

export function RateProgrammeForm({ enrolmentId }: { enrolmentId: string }) {
  const { alert, pending, run } = useRun();
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(() => rateProgramme({ enrolmentId, programmeStars: Number(text(form, "programmeStars")), supervisorStars: Number(text(form, "supervisorStars")), comment: text(form, "comment") }), "Thanks for your rating.");
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        {(["programmeStars", "supervisorStars"] as const).map((name) => (
          <label key={name} className={LABEL_CLASS}>
            {name === "programmeStars" ? "Programme" : "Supervisor"} (1–5)
            <select name={name} defaultValue="5" className={inputClassName()}>
              {[5, 4, 3, 2, 1].map((stars) => (
                <option key={stars}>{stars}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <label className={LABEL_CLASS}>
        Comment <span className="font-normal text-ink-muted">(optional)</span>
        <textarea name="comment" rows={2} maxLength={2000} className={`${inputClassName()} py-2`} />
      </label>
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>
          Send rating
        </Button>
      </div>
    </Shell>
  );
}

// ─── Partners ──────────────────────────────────────────────────────────────

export function RegisterPartnerForm() {
  const { alert, errors, pending, run } = useRun();
  const field = (name: string, label: string, type = "text") => (
    <label className={LABEL_CLASS}>
      {label}
      <input name={name} type={type} className={inputClassName(Boolean(errors[name]))} />
      {errors[name] ? <span className={ERROR_CLASS}>{errors[name]}</span> : null}
    </label>
  );
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(
          () =>
            registerPartner({
              legalName: text(form, "legalName"),
              website: text(form, "website"),
              registrationNumber: text(form, "registrationNumber"),
              country: text(form, "country"),
              contactName: text(form, "contactName"),
              contactEmail: text(form, "contactEmail"),
              acceptAgreement: form.get("acceptAgreement") === "on" ? true : (false as unknown as true),
            }),
          "Sent. We'll verify your organisation and get back to you.",
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {field("legalName", "Legal name")}
        {field("website", "Website (https://)", "url")}
        {field("registrationNumber", "Registration number")}
        {field("country", "Country code (e.g. PK)")}
        {field("contactName", "Contact person")}
        {field("contactEmail", "Official email (on your website's domain)", "email")}
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="acceptAgreement" className="mt-1" />
        I accept the Admission Architect partner agreement on behalf of this organisation.
      </label>
      {errors.acceptAgreement ? <span className={ERROR_CLASS}>{errors.acceptAgreement}</span> : null}
      <div>
        <Button type="submit" disabled={pending}>
          Register organisation
        </Button>
      </div>
    </Shell>
  );
}

export function AddMemberForm({ orgId }: { orgId: string }) {
  const { alert, pending, run } = useRun();
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        run(() => addPartnerMember({ orgId, email: text(new FormData(event.currentTarget), "email") }), "Added.");
      }}
    >
      <label className={LABEL_CLASS}>
        Add a supervisor by email (they need a partner account)
        <input name="email" type="email" className={inputClassName()} />
      </label>
      <div>
        <Button type="submit" variant="secondary" disabled={pending}>
          Add
        </Button>
      </div>
    </Shell>
  );
}

export function SafeguardingButton() {
  const { alert, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <div>
        <Button type="button" disabled={pending} onClick={() => run(() => acceptSafeguarding({}), "Thank you. You can now work with interns under 18.")}>
          I accept the safeguarding code
        </Button>
      </div>
    </div>
  );
}

export function ProgrammeStatusButtons({ programmeId, status, isManager }: { programmeId: string; status: string; isManager: boolean }) {
  const { alert, pending, run } = useRun();
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-col gap-2">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <div className="flex flex-wrap items-center gap-2">
        {status === "draft" ? (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => run(() => submitProgramme({ programmeId }), "Sent for review.")}>
            Send for review
          </Button>
        ) : null}
        {isManager && ["draft", "in_review"].includes(status) ? (
          <Button type="button" disabled={pending} onClick={() => run(() => publishProgramme({ programmeId }), "Published.")}>
            Publish
          </Button>
        ) : null}
        {isManager && status === "in_progress" ? (
          <Button type="button" variant="secondary" disabled={pending} onClick={() => run(() => completeProgramme({ programmeId }), "Programme completed.")}>
            Mark completed
          </Button>
        ) : null}
        {isManager && ["draft", "in_review", "published"].includes(status) ? (
          <>
            <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason to cancel" className={`${inputClassName()} max-w-xs`} />
            <Button type="button" variant="ghost" disabled={pending || reason.trim().length < 5} onClick={() => run(() => cancelProgramme({ programmeId, reason }), "Cancelled. Applicants were told and payments refunded.")}>
              Cancel programme
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

const APPLICANT_ACTIONS: Record<string, { action: "shortlist" | "interview" | "waitlist" | "reject" | "offer"; label: string }[]> = {
  submitted: [
    { action: "shortlist", label: "Shortlist" },
    { action: "interview", label: "Interview" },
    { action: "offer", label: "Offer" },
    { action: "reject", label: "Reject" },
  ],
  shortlisted: [
    { action: "interview", label: "Interview" },
    { action: "offer", label: "Offer" },
    { action: "waitlist", label: "Waitlist" },
    { action: "reject", label: "Reject" },
  ],
  interview: [
    { action: "offer", label: "Offer" },
    { action: "waitlist", label: "Waitlist" },
    { action: "reject", label: "Reject" },
  ],
  waitlisted: [
    { action: "offer", label: "Offer" },
    { action: "shortlist", label: "Shortlist" },
    { action: "reject", label: "Reject" },
  ],
  offered: [{ action: "reject", label: "Withdraw offer" }],
};

export function ApplicantActions({ applicationId, status }: { applicationId: string; status: string }) {
  const { alert, pending, run } = useRun();
  const actions = APPLICANT_ACTIONS[status] ?? [];
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <div className="flex flex-wrap gap-2">
        {actions.map(({ action, label }) => (
          <Button key={action} type="button" variant={action === "offer" ? "primary" : action === "reject" ? "ghost" : "secondary"} disabled={pending} onClick={() => run(() => moveApplication({ applicationId, action }))}>
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function ReviewForm({ submissionId, canRevise }: { submissionId: string; canRevise: boolean }) {
  const { alert, errors, pending, run } = useRun();
  const [decision, setDecision] = useState<"" | "accepted" | "revision_requested" | "rejected">("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const score = text(form, "score");
        if (!decision) {
          setDecisionError("Choose a decision.");
          return;
        }
        setDecisionError(null);
        run(() => reviewSubmission({ submissionId, decision, score: score ? Number(score) : null, feedback: text(form, "feedback") }), "Review saved.");
      }}
    >
      <div className="grid grid-cols-[1fr_7rem] items-start gap-2">
        <label className={LABEL_CLASS}>
          Decision
          <select
            value={decision}
            onChange={(event) => {
              setDecision(event.target.value as typeof decision);
              setDecisionError(null);
            }}
            aria-invalid={decisionError ? true : undefined}
            className={inputClassName(Boolean(decisionError))}
          >
            <option value="" disabled>
              Choose a decision
            </option>
            <option value="accepted">Accept</option>
            {canRevise ? <option value="revision_requested">Ask for changes</option> : null}
            <option value="rejected">Reject</option>
          </select>
          {decisionError ? <span className={ERROR_CLASS}>{decisionError}</span> : null}
        </label>
        <label className={LABEL_CLASS}>
          Score /100
          <input name="score" inputMode="numeric" className={inputClassName(Boolean(errors.score))} />
        </label>
      </div>
      <label className={LABEL_CLASS}>
        Feedback
        <textarea name="feedback" rows={3} maxLength={5000} className={`${inputClassName(Boolean(errors.feedback))} py-2`} />
        {errors.feedback ? <span className={ERROR_CLASS}>{errors.feedback}</span> : null}
      </label>
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          Save review
        </Button>
      </div>
    </Shell>
  );
}

/** One tappable row per intern: the whole row toggles the box, and the ticked row is highlighted. */
const ATTENDEE_ROW =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-control border border-line bg-surface px-3 py-2 text-base font-semibold text-ink has-checked:border-brand has-checked:bg-brand-soft has-focus-visible:ring-2 has-focus-visible:ring-link";

export function CheckInForm({ programmeId, interns }: { programmeId: string; interns: { id: string; name: string }[] }) {
  const { alert, pending, run } = useRun();
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const at = text(form, "at");
        run(() => recordCheckIn({ programmeId, title: text(form, "title"), at: at ? new Date(at).toISOString() : "", present: form.getAll("present").map(String) }), "Attendance saved.");
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LABEL_CLASS}>
          Check-in
          <input name="title" placeholder="Week 2 check-in" className={inputClassName()} />
        </label>
        <DateField name="at" label="When" withTime />
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Who attended</legend>
        <ul className="flex flex-col gap-2">
          {interns.map((intern) => (
            <li key={intern.id}>
              <label className={ATTENDEE_ROW}>
                <input type="checkbox" name="present" value={intern.id} defaultChecked className="size-5 shrink-0 accent-brand" />
                <span className="min-w-0 break-words">{intern.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          Save attendance
        </Button>
      </div>
    </Shell>
  );
}

export function EvaluationForm({ enrolmentId }: { enrolmentId: string }) {
  const { alert, errors, pending, run } = useRun();
  const skills = ["Quality of work", "Communication", "Reliability", "Initiative"];
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(() => submitEvaluation({ enrolmentId, skills: skills.map((skill, index) => ({ skill, rating: Number(text(form, `skill${index}`)) })), comments: text(form, "comments") }), "Evaluation saved.");
      }}
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {skills.map((skill, index) => (
          <label key={skill} className={LABEL_CLASS}>
            {skill}
            <select name={`skill${index}`} defaultValue="4" className={inputClassName()}>
              {[5, 4, 3, 2, 1].map((stars) => (
                <option key={stars}>{stars}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <label className={LABEL_CLASS}>
        Final comments (at least 20 characters)
        <textarea name="comments" rows={3} maxLength={5000} className={`${inputClassName(Boolean(errors.comments))} py-2`} />
        {errors.comments ? <span className={ERROR_CLASS}>{errors.comments}</span> : null}
      </label>
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          Save evaluation
        </Button>
      </div>
    </Shell>
  );
}

/** VINT-05, R83: opens the intern's submitted file through a 5-minute link made for this person. */
export function SubmissionFileButton({ submissionId }: { submissionId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        className="self-start text-sm font-medium text-brand-strong underline disabled:opacity-60"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await getSubmissionFileLink({ submissionId });
            if (!result.ok) return setError(result.error.message);
            window.location.href = result.data.url;
          })
        }
      >
        {pending ? "Opening the file…" : "Open the submitted file"}
      </button>
      {error ? (
        <span role="alert" className="text-sm text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}

/**
 * "Issue certificate" stays disabled, with the reason in words, until the page's own
 * eligibility says the intern qualifies. The server still checks everything again.
 */
export function IssueCertificateButton({ enrolmentId, canOverride, blockedReason = null }: { enrolmentId: string; canOverride: boolean; blockedReason?: string | null }) {
  const { alert, pending, run } = useRun();
  const [reason, setReason] = useState("");
  const reasonId = `certificate-reason-${enrolmentId}`;
  return (
    <div className="flex flex-col gap-2">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      {blockedReason ? (
        <p id={reasonId} className="text-sm text-ink-muted">
          {blockedReason}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={pending || Boolean(blockedReason)}
          aria-describedby={blockedReason ? reasonId : undefined}
          onClick={() => run(() => issueCertificate({ enrolmentId }), "Certificate issued.")}
        >
          Issue certificate
        </Button>
        {canOverride ? (
          <>
            <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Override reason (Super Admin)" className={`${inputClassName()} max-w-xs`} />
            <Button type="button" variant="ghost" disabled={pending || reason.trim().length < 10} onClick={() => run(() => issueCertificate({ enrolmentId, override: true, reason }), "Certificate issued with an override.")}>
              Issue with override
            </Button>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function RateInternForm({ enrolmentId }: { enrolmentId: string }) {
  const { alert, pending, run } = useRun();
  return (
    <Shell
      alert={alert}
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        run(() => rateIntern({ enrolmentId, stars: Number(text(form, "stars")), comment: text(form, "comment") }), "Rating saved (only admins see it).");
      }}
    >
      <div className="grid grid-cols-[7rem_1fr] gap-2">
        <label className={LABEL_CLASS}>
          Intern (1–5)
          <select name="stars" defaultValue="4" className={inputClassName()}>
            {[5, 4, 3, 2, 1].map((stars) => (
              <option key={stars}>{stars}</option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Comment
          <input name="comment" maxLength={2000} className={inputClassName()} />
        </label>
      </div>
      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          Rate intern
        </Button>
      </div>
    </Shell>
  );
}

// ─── Programme managers ────────────────────────────────────────────────────

export function PartnerReviewButtons({ orgId, status, domainMatches }: { orgId: string; status: string; domainMatches: boolean }) {
  const { alert, pending, run } = useRun();
  const [reason, setReason] = useState("");
  const buttons: { action: "review" | "approve" | "reject" | "suspend" | "reinstate"; label: string; when: string[] }[] = [
    { action: "review", label: "Start review", when: ["applied"] },
    { action: "approve", label: domainMatches ? "Approve" : "Approve with override", when: ["applied", "under_review"] },
    { action: "reject", label: "Reject", when: ["applied", "under_review"] },
    { action: "suspend", label: "Suspend", when: ["approved"] },
    { action: "reinstate", label: "Reinstate", when: ["suspended"] },
  ];
  return (
    <div className="flex flex-col gap-2">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder={domainMatches ? "Reason (for reject or suspend)" : "Reason (needed to approve: email and website differ)"} className={inputClassName()} />
      <div className="flex flex-wrap gap-2">
        {buttons
          .filter((button) => button.when.includes(status))
          .map((button) => (
            <Button key={button.action} type="button" variant={button.action === "approve" ? "primary" : "secondary"} disabled={pending} onClick={() => run(() => reviewPartner({ orgId, action: button.action, overrideDomain: button.action === "approve" && !domainMatches, reason }))}>
              {button.label}
            </Button>
          ))}
      </div>
    </div>
  );
}

export function EnrolmentChangeForm({ enrolmentId }: { enrolmentId: string }) {
  const { alert, pending, run } = useRun();
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-col gap-2">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <div className="flex flex-wrap items-center gap-2">
        <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason (at least 10 characters)" className={`${inputClassName()} max-w-sm`} />
        <Button type="button" variant="ghost" disabled={pending || reason.trim().length < 10} onClick={() => run(() => changeEnrolment({ enrolmentId, status: "withdrawn", reason }))}>
          Mark withdrawn
        </Button>
        <Button type="button" variant="ghost" disabled={pending || reason.trim().length < 10} onClick={() => run(() => changeEnrolment({ enrolmentId, status: "removed", reason }))}>
          Remove intern
        </Button>
      </div>
    </div>
  );
}

export function RevokeCertificateForm({ certificateId }: { certificateId: string }) {
  const { alert, pending, run } = useRun();
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-col gap-2">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <div className="flex flex-wrap items-center gap-2">
        <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Reason (shown internally)" className={`${inputClassName()} max-w-xs`} />
        <Button type="button" variant="ghost" disabled={pending || reason.trim().length < 10} onClick={() => run(() => revokeCertificate({ certificateId, reason }), "Revoked.")}>
          Revoke
        </Button>
      </div>
    </div>
  );
}

export function CloseReportForm({ reportId }: { reportId: string }) {
  const { alert, pending, run } = useRun();
  const [resolution, setResolution] = useState("");
  return (
    <div className="flex flex-col gap-2">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <div className="flex flex-wrap items-center gap-2">
        <input value={resolution} onChange={(event) => setResolution(event.target.value)} placeholder="What was done" className={`${inputClassName()} max-w-sm`} />
        <Button type="button" variant="secondary" disabled={pending || resolution.trim().length < 5} onClick={() => run(() => closeReport({ reportId, resolution }))}>
          Close report
        </Button>
      </div>
    </div>
  );
}
