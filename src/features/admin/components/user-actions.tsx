"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { restoreAccount } from "@/features/profiles/server/actions";

import { changeUserRole, resetUserTwoStep, setMentorJobs, setUserStatus } from "../server/actions";

type Message = { tone: "error" | "success"; text: string } | null;
type Result = { ok: true } | { ok: false; error: { message: string; details: { message: string }[] } };

function useRun() {
  const router = useRouter();
  const [message, setMessage] = useState<Message>(null);
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<Result>, success: string) =>
    startTransition(async () => {
      const result = await work();
      setMessage(result.ok ? { tone: "success", text: success } : { tone: "error", text: result.error.details[0]?.message ?? result.error.message });
      router.refresh();
    });
  return { message, pending, run };
}

const REASON_MESSAGE = "Give a reason (at least 5 characters).";

/** The question asked before suspending someone. */
export function suspendQuestion(name: string): string {
  return `Suspend ${name}? They won't be able to sign in.`;
}

const ROLES = ["student", "parent", "mentor", "partner", "content_editor", "admin", "super_admin"];

/** ADM: account actions. The server checks every permission again and audits each change. */
export function UserActions({ userId, name, status, role, canAssignRoles, pendingDeletion }: { userId: string; name: string; status: string; role: string; canAssignRoles: boolean; pendingDeletion: boolean }) {
  const { message, pending, run } = useRun();
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const suspended = status === "suspended";
  const changeStatus = () => {
    setConfirming(false);
    run(() => setUserStatus({ userId, status: suspended ? "active" : "suspended", reason }), suspended ? "Reactivated." : "Suspended and signed out everywhere.");
  };
  return (
    <div className="flex flex-col gap-6">
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      {pendingDeletion ? (
        <div>
          <p className="mb-2">This account asked to be deleted. You can restore it before the erase date if the person asks.</p>
          <Button variant="secondary" disabled={pending} onClick={() => run(() => restoreAccount({ userId }), "Account restored.")}>Restore account</Button>
        </div>
      ) : null}
      {status === "suspended" || ["active", "pending_guardian_consent", "pending_profile"].includes(status) ? (
        <form
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            // The reason is required (the server asks for at least 5 characters too).
            if (reason.trim().length < 5) {
              setReasonError(REASON_MESSAGE);
              return;
            }
            setReasonError(null);
            // Suspending signs them out everywhere, so it asks first; reactivating doesn't.
            if (suspended) changeStatus();
            else setConfirming(true);
          }}
          className="flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-end gap-2">
            <label className={LABEL_CLASS}>
              Reason (required)
              <input
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  setReasonError(null);
                  setConfirming(false);
                }}
                required
                maxLength={500}
                aria-invalid={reasonError ? true : undefined}
                aria-describedby={reasonError ? `reason-error-${userId}` : undefined}
                className={`${inputClassName(Boolean(reasonError))} w-72 max-w-full`}
              />
            </label>
            {!confirming ? (
              <Button type="submit" variant={suspended ? "primary" : "secondary"} disabled={pending}>
                {suspended ? "Reactivate" : "Suspend"}
              </Button>
            ) : null}
          </div>
          {reasonError ? (
            <span id={`reason-error-${userId}`} className="text-sm font-medium text-danger">
              {reasonError}
            </span>
          ) : null}
          {confirming ? (
            <div role="alertdialog" aria-labelledby={`suspend-confirm-${userId}`} className="flex flex-col gap-3 rounded-card border border-danger/40 bg-danger-soft p-4">
              <p id={`suspend-confirm-${userId}`} className="font-semibold text-ink">
                {suspendQuestion(name)}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="primary" disabled={pending} onClick={changeStatus}>
                  Yes, suspend
                </Button>
                <Button type="button" variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
        </form>
      ) : null}
      {canAssignRoles ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className={LABEL_CLASS}>
            Role
            <select defaultValue={role} onChange={(event) => run(() => changeUserRole({ userId, role: event.target.value }), "Role changed. They've been signed out.")} disabled={pending} className={inputClassName()}>
              {ROLES.map((option) => <option key={option} value={option}>{option.replace("_", " ")}</option>)}
            </select>
          </label>
          <Button variant="ghost" disabled={pending} onClick={() => run(() => resetUserTwoStep({ userId }), "Two-step reset. They'll set it up again at their next sign-in.")}>Reset two-step sign-in</Button>
        </div>
      ) : null}
    </div>
  );
}

const JOB_OPTIONS = [
  { job: "counsellor", label: "Counsellor", hint: "Study-abroad enquiries and guidance" },
  { job: "internship_mentor", label: "Internship mentor", hint: "Teaches the virtual internships" },
] as const;

/** What this mentor does for us. Staff only. A mentor with neither ticked can't be given enquiries. */
export function MentorJobsForm({ userId, jobs }: { userId: string; jobs: readonly string[] }) {
  const { message, pending, run } = useRun();
  const [ticked, setTicked] = useState<readonly string[]>(jobs);
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        run(() => setMentorJobs({ userId, jobs: [...ticked] }), "Saved.");
      }}
      className="flex flex-col items-start gap-3"
    >
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm text-ink-muted">Tick one or both. Students don&apos;t see this. Only ticked mentors appear in the &quot;Assign to&quot; list on enquiries.</legend>
        {JOB_OPTIONS.map(({ job, label, hint }) => (
          <label key={job} className="flex min-h-11 items-center gap-3 text-ink">
            <input
              type="checkbox"
              checked={ticked.includes(job)}
              onChange={(event) => setTicked(event.target.checked ? [...ticked, job] : ticked.filter((other) => other !== job))}
              className="size-5 shrink-0 accent-brand"
            />
            <span>
              <span className="font-semibold">{label}</span> <span className="text-sm text-ink-muted">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Saving…" : "Save jobs"}
      </Button>
    </form>
  );
}
