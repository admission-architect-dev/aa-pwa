"use client";

import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { linkGoogle } from "@/features/auth/server/actions";

import { fieldErrors, formValues } from "./field-errors";

/** AUTH-04: confirm the password once, then go to Google to connect it. */
export function ConnectGoogleForm() {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    startTransition(async () => {
      const result = await linkGoogle({ currentPassword: values.currentPassword ?? "" });
      if (result.ok) {
        window.location.assign(result.data.url);
        return;
      }
      setErrors(fieldErrors(result.error));
      setFormError(result.error.details.length > 0 ? null : result.error.message);
    });
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-sm flex-col gap-4">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <TextField
        name="currentPassword"
        label="Your password"
        type="password"
        autoComplete="current-password"
        hint="We ask again so nobody else can connect their Google account to yours."
        required
        error={errors.currentPassword}
      />
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Opening Google…" : "Connect Google"}
      </Button>
    </form>
  );
}
