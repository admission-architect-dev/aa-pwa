"use client";

import { type FormEvent, useEffect, useState, useTransition } from "react";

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
  // Same as the sign-in button: stay disabled while the browser loads Google.
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLeaving(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    startTransition(async () => {
      const result = await linkGoogle({ currentPassword: values.currentPassword ?? "" });
      if (result.ok) {
        setLeaving(true);
        window.location.assign(result.data.url);
        return;
      }
      setErrors(fieldErrors(result.error));
      setFormError(result.error.details.length > 0 ? null : result.error.message);
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex max-w-sm flex-col gap-4">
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
      <Button type="submit" variant="secondary" disabled={pending || leaving}>
        {pending || leaving ? "Opening Google…" : "Connect Google"}
      </Button>
    </form>
  );
}
