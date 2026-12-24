"use client";

import Link from "next/link";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { useFormErrors } from "@/components/forms/use-form-errors";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { signUp } from "@/features/auth/server/actions";

import { fieldErrors, formValues } from "./field-errors";
import { KeepNextLink } from "./keep-next-link";

/** AUTH-01 / SRD 3.3 sign-up form. The server re-validates everything. */
export function SignUpForm() {
  const [pending, startTransition] = useTransition();
  const { formRef, errors, formError, showErrors, fieldEvents } = useFormErrors();
  const [sentTo, setSentTo] = useState<string | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    startTransition(async () => {
      const result = await signUp({
        name: values.name ?? "",
        email: values.email ?? "",
        password: values.password ?? "",
        dateOfBirth: values.dateOfBirth ?? "",
        countryCode: values.countryCode ?? "",
        acceptTerms: values.acceptTerms === "on",
        next: new URLSearchParams(window.location.search).get("next") ?? undefined,
      });
      if (result.ok) {
        setSentTo(values.email?.trim() ?? "");
        return;
      }
      showErrors(fieldErrors(result.error), result.error.details.length > 0 ? "Check the highlighted fields." : result.error.message);
    });
  }

  if (sentTo !== null) {
    return (
      <FormAlert tone="success">
        <p className="font-semibold">Check your email</p>
        <p className="mt-1">
          If <strong>{sentTo}</strong> can be used, we&apos;ve sent a link to confirm it. The link works once and expires in 24 hours.
        </p>
      </FormAlert>
    );
  }

  return (
    <form method="post" ref={formRef} {...fieldEvents} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <TextField name="name" label="Full name" autoComplete="name" required maxLength={100} error={errors.name} />
      <TextField name="email" label="Email" type="email" autoComplete="email" required maxLength={254} error={errors.email} />
      <TextField
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters. A short phrase is easy to remember."
        required
        minLength={10}
        maxLength={128}
        error={errors.password}
      />
      <DateField name="dateOfBirth" label="Date of birth" autoComplete="bday" required years={{ from: new Date().getFullYear() - 100, to: new Date().getFullYear() }} error={errors.dateOfBirth} />
      <TextField
        name="countryCode"
        label="Country of residence"
        hint="2-letter code, for example PK or GB."
        autoComplete="country"
        required
        maxLength={2}
        error={errors.countryCode}
      />
      <div className="flex flex-col gap-1.5">
        <label className="flex items-start gap-3 text-sm text-ink">
          <input
            type="checkbox"
            name="acceptTerms"
            aria-invalid={errors.acceptTerms ? true : undefined}
            aria-describedby={errors.acceptTerms ? "field-acceptTerms-error" : undefined}
            className="mt-0.5 size-5 accent-brand"
          />
          <span>
            I accept the <Link href="/terms">Terms of Use</Link> and <Link href="/privacy">Privacy Policy</Link>.
          </span>
        </label>
        {errors.acceptTerms ? (
          <p id="field-acceptTerms-error" className="text-sm font-medium text-danger">
            {errors.acceptTerms}
          </p>
        ) : null}
      </div>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Creating your account…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-ink-muted">
        Already have an account? <KeepNextLink href="/login">Log in</KeepNextLink>
      </p>
    </form>
  );
}
