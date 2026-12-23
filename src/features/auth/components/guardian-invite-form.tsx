"use client";

import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { inviteGuardian } from "@/features/auth/server/actions";

import { fieldErrors, formValues } from "./field-errors";

/** AUTH-08: an under-18 student asks a parent or guardian to approve their account. */
export function GuardianInviteForm() {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    startTransition(async () => {
      const result = await inviteGuardian({ guardianEmail: values.guardianEmail ?? "" });
      if (result.ok) {
        setSentTo(result.data.guardianEmail);
        setErrors({});
        setFormError(null);
        return;
      }
      setErrors(fieldErrors(result.error));
      setFormError(result.error.details.length > 0 ? null : result.error.message);
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-5">
      {sentTo ? (
        <FormAlert tone="success">
          We&apos;ve emailed <strong>{sentTo}</strong>. The link works once and expires in 7 days. Sending a new one cancels the old link.
        </FormAlert>
      ) : null}
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <TextField
        name="guardianEmail"
        label="Parent's or guardian's email"
        type="email"
        autoComplete="off"
        required
        maxLength={254}
        error={errors.guardianEmail}
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : sentTo ? "Send a new link" : "Send the request"}
      </Button>
    </form>
  );
}
