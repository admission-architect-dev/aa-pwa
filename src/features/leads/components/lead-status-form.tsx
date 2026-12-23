"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { Button } from "@/components/ui/button";

import { LEAD_TRANSITIONS, type LeadStatus } from "../constants/lead.constants";
import { changeLeadStatus } from "../server/actions";

/** Moves a lead to one of the statuses its current status allows. */
export function LeadStatusForm({ leadId, status }: { leadId: string; status: LeadStatus }) {
  const router = useRouter();
  const options = LEAD_TRANSITIONS[status];
  const [next, setNext] = useState<string>(options[0] ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (options.length === 0) return <p className="text-sm text-ink-muted">This lead is closed.</p>;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await changeLeadStatus({ leadId, status: next, ...(next === "lost" ? { lostReason: reason } : {}) });
      if (!result.ok) {
        setError(result.error.details[0]?.message ?? result.error.message);
        return;
      }
      setReason("");
      setNext(LEAD_TRANSITIONS[result.data.status][0] ?? "");
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-3">
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Move to
        <select
          value={next}
          onChange={(event) => setNext(event.target.value)}
          className="min-h-11 rounded-lg border border-line-strong bg-surface px-3 text-base font-normal capitalize"
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </label>
      {next === "lost" ? (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Reason
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
            maxLength={500}
            rows={3}
            className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-base font-normal"
          />
        </label>
      ) : null}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Update status"}
        </Button>
      </div>
    </form>
  );
}
