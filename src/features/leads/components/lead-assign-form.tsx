"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { assignLead } from "../server/actions";

type Assignee = { id: string; name: string; job: string; isMe: boolean; matches: boolean };

const option = (person: Assignee) => (
  <option key={person.id} value={person.id}>
    {person.isMe ? `Assign to me (${person.job})` : `${person.name} (${person.job})`}
  </option>
);

/** Gives an enquiry to someone, changes the person, or unassigns it. The server checks the choice again. */
export function LeadAssignForm({ leadId, ownerId, ownerName, assignees }: { leadId: string; ownerId: string | null; ownerName: string | null; assignees: readonly Assignee[] }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(ownerId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const me = assignees.filter((person) => person.isMe);
  const matching = assignees.filter((person) => !person.isMe && person.matches);
  const others = assignees.filter((person) => !person.isMe && !person.matches);
  // Someone who has it but is no longer on the list (suspended, or a mentor with no job ticked).
  const offList = ownerId !== null && !assignees.some((person) => person.id === ownerId);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await assignLead({ leadId, assigneeId: chosen || null });
      if (!result.ok) {
        setError(result.error.details[0]?.message ?? result.error.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} className="flex flex-col gap-3">
      <p className="font-semibold">{ownerName ?? "Unassigned"}</p>
      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      <label className={LABEL_CLASS}>
        Assign to
        <select value={chosen} onChange={(event) => setChosen(event.target.value)} disabled={pending} className={`${inputClassName()} font-normal`}>
          <option value="">Unassigned</option>
          {offList ? <option value={ownerId}>{ownerName} (not on the list)</option> : null}
          {me.map(option)}
          {matching.length > 0 ? <optgroup label="Best match">{matching.map(option)}</optgroup> : null}
          {others.length > 0 ? <optgroup label="Everyone else">{others.map(option)}</optgroup> : null}
        </select>
      </label>
      <div>
        <Button type="submit" disabled={pending || chosen === (ownerId ?? "")}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
