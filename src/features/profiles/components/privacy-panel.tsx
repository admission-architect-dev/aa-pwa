"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { requestAccountDeletion, requestDataExport } from "../server/actions";
import { DISPLAY_TIME_ZONE } from "@/lib/time/format-date";

/** PROF-05: ask for a copy of your data. The link arrives by email. */
export function DataExportButton({ status, nextAllowedAt }: { status: string; nextAllowedAt: string | null }) {
  const router = useRouter();
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const waiting = nextAllowedAt !== null;
  return (
    <div className="flex flex-col gap-3">
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      {status === "pending" ? <p className="text-ink-muted">We&apos;re preparing your export. We&apos;ll email you a link when it&apos;s ready.</p> : null}
      {status === "ready" ? <p className="text-ink-muted">Your export is ready. Use the link in the email we sent you (it works for 24 hours).</p> : null}
      <div>
        <Button
          variant="secondary"
          disabled={pending || waiting}
          onClick={() =>
            startTransition(async () => {
              const result = await requestDataExport({});
              setMessage(
                result.ok
                  ? { tone: "success", text: "We're preparing your export and will email you a download link." }
                  : { tone: "error", text: result.error.message },
              );
              router.refresh();
            })
          }
        >
          {pending ? "Asking…" : "Download my data"}
        </Button>
      </div>
      {waiting ? (
        <p className="text-sm text-ink-muted">You can ask for another export after {new Date(nextAllowedAt).toLocaleString("en-GB", { timeZone: DISPLAY_TIME_ZONE })}.</p>
      ) : null}
    </div>
  );
}

/** AUTH-10: delete the account. Typing DELETE (and the password, if there is one) confirms it. */
export function DeleteAccountForm({ hasPassword }: { hasPassword: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await requestAccountDeletion({
        confirm: String(data.get("confirm") ?? ""),
        ...(hasPassword ? { currentPassword: String(data.get("currentPassword") ?? "") } : {}),
      });
      if (!result.ok) {
        setError(result.error.details[0]?.message ?? result.error.message);
        return;
      }
      router.replace("/");
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-4 rounded-card border border-danger/40 bg-surface p-4">
      <p>
        We close your account straight away and erase your personal data after 30 days. Invoices we must keep by law stay, without your name.
        You&apos;ll be signed out everywhere.
      </p>
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {hasPassword ? (
        <label className={LABEL_CLASS}>
          Your password
          <input name="currentPassword" type="password" autoComplete="current-password" required className={inputClassName()} />
        </label>
      ) : null}
      <label className={LABEL_CLASS}>
        Type DELETE to confirm
        <input name="confirm" autoComplete="off" required pattern="DELETE" className={inputClassName()} />
      </label>
      <div>
        <Button type="submit" disabled={pending} className="bg-danger text-white hover:bg-danger">
          {pending ? "Deleting…" : "Delete my account"}
        </Button>
      </div>
    </form>
  );
}
