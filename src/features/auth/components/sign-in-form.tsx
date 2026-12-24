"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { resendVerification, signIn } from "@/features/auth/server/actions";
import { WAITLIST_HREF } from "@/features/auth/sign-up-status";

import { fieldErrors, formValues } from "./field-errors";
import { KeepNextLink } from "./keep-next-link";
import { TurnstileWidget } from "./turnstile-widget";

/** AUTH-03 sign-in form, with the CAPTCHA step and a resend-link option for unconfirmed emails. */
export function SignInForm({ signUpOpen }: { signUpOpen: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [needsCaptcha, setNeedsCaptcha] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  // A Turnstile token works once: after each attempt, remount the widget for a fresh one.
  const [captchaRound, setCaptchaRound] = useState(0);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const onToken = useCallback((token: string | null) => setCaptchaToken(token), []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form);
    setNotice(null);
    startTransition(async () => {
      const result = await signIn({
        email: values.email ?? "",
        password: values.password ?? "",
        ...(captchaToken ? { turnstileToken: captchaToken } : {}),
        next: new URLSearchParams(window.location.search).get("next") ?? undefined,
      });
      if (result.ok) {
        // Next keeps visited pages alive in the background with what was typed into them:
        // clear the password so it isn't still sitting in this form after signing out.
        form.reset();
        // RBAC-04: Admin and Super Admin continue to the two-step code.
        router.push(result.data.status === "signed_in" ? result.data.home : `/two-step${window.location.search}`);
        router.refresh();
        return;
      }
      if (captchaToken) {
        setCaptchaToken(null);
        setCaptchaRound((round) => round + 1);
      }
      const codes = new Set(result.error.details.map((detail) => detail.code));
      setNeedsCaptcha(codes.has("captcha_required") || needsCaptcha);
      setUnverifiedEmail(codes.has("email_not_verified") ? (values.email ?? null) : null);
      const fields = fieldErrors(result.error);
      delete fields.turnstileToken;
      setErrors(fields);
      setFormError(result.error.message);
    });
  }

  function onResend() {
    if (!unverifiedEmail) return;
    startTransition(async () => {
      const result = await resendVerification({ email: unverifiedEmail, next: new URLSearchParams(window.location.search).get("next") ?? undefined });
      setFormError(null);
      setNotice(result.ok ? "We've sent a new link. It works once and expires in 24 hours." : result.error.message);
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      {notice ? <FormAlert tone="success">{notice}</FormAlert> : null}
      <TextField name="email" label="Email" type="email" autoComplete="email" required error={errors.email} />
      <TextField name="password" label="Password" type="password" autoComplete="current-password" required error={errors.password} />
      {needsCaptcha ? <TurnstileWidget key={captchaRound} onToken={onToken} /> : null}
      <Button type="submit" size="lg" disabled={pending || (needsCaptcha && !captchaToken)}>
        {pending ? "Signing in…" : "Log in"}
      </Button>
      {unverifiedEmail ? (
        <Button variant="secondary" onClick={onResend} disabled={pending}>
          Send a new confirmation link
        </Button>
      ) : null}
      <p className="text-center text-sm text-ink-muted">
        <Link href="/forgot-password">Forgot your password?</Link>
        <span aria-hidden="true"> · </span>
        {signUpOpen ? <KeepNextLink href="/register">Create an account</KeepNextLink> : <Link href={WAITLIST_HREF}>Join the waitlist</Link>}
      </p>
    </form>
  );
}
