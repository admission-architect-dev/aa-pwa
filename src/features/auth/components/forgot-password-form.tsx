"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { requestPasswordReset } from "@/features/auth/server/actions";

import { fieldErrors, formValues } from "./field-errors";
import { TurnstileWidget } from "./turnstile-widget";

/** AUTH-07 request form. The answer is the same whether or not the email has an account. */
export function ForgotPasswordForm() {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const onToken = useCallback((token: string | null) => setCaptchaToken(token), []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    startTransition(async () => {
      const result = await requestPasswordReset({ email: values.email ?? "", turnstileToken: captchaToken ?? "" });
      // Each Turnstile token works once.
      setCaptchaToken(null);
      setCaptchaRound((round) => round + 1);
      if (result.ok) {
        setSent(true);
        return;
      }
      const fields = fieldErrors(result.error);
      delete fields.turnstileToken;
      setErrors(fields);
      setFormError(result.error.message);
    });
  }

  if (sent) {
    return (
      <FormAlert tone="success">
        <p className="font-semibold">Check your email</p>
        <p className="mt-1">If that email has an account, we&apos;ve sent a link to reset the password. It works once and expires in 30 minutes.</p>
      </FormAlert>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <TextField name="email" label="Email" type="email" autoComplete="email" required error={errors.email} />
      <TurnstileWidget key={captchaRound} onToken={onToken} />
      <Button type="submit" size="lg" disabled={pending || !captchaToken}>
        {pending ? "Sending…" : "Send reset link"}
      </Button>
      <p className="text-center text-sm text-ink-muted">
        <Link href="/login">Back to log in</Link>
      </p>
    </form>
  );
}
