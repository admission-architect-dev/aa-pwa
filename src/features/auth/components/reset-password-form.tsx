"use client";

import Link from "next/link";
import { type FormEvent, useState, useSyncExternalStore, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button, buttonClassName } from "@/components/ui/button";
import { resetPassword } from "@/features/auth/server/actions";

import { fieldErrors, formValues } from "./field-errors";

/** The token from a "#token=…" link, read only in the browser (fragments never reach the server). */
export function tokenFromHash(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  return value ? value : null;
}

const subscribeToHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

/**
 * AUTH-07: set a new password from a reset link. Submitting needs a click, so email scanners can't use up the link.
 * New links carry the token after "#" so it stays out of request logs; `queryToken` still accepts links sent before that.
 */
export function ResetPasswordForm({ token: queryToken }: { token: string | null }) {
  const hashToken = useSyncExternalStore(subscribeToHash, () => tokenFromHash(window.location.hash), () => undefined);
  const token = queryToken ?? hashToken;
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (token === undefined) return <p className="text-ink-muted">Loading…</p>;
  if (!token) {
    return (
      <FormAlert tone="error">
        This link is incomplete. Open the link from your email again, or <Link href="/forgot-password">request a new one</Link>.
      </FormAlert>
    );
  }
  if (done) {
    return (
      <div className="flex flex-col gap-5">
        <FormAlert tone="success">Your password has been changed and you&apos;ve been signed out everywhere. Log in with your new password.</FormAlert>
        <Link href="/login" className={buttonClassName({ size: "lg" })}>
          Log in
        </Link>
      </div>
    );
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    if (values.newPassword !== values.confirmPassword) {
      setErrors({ confirmPassword: "The two passwords don't match." });
      setFormError(null);
      return;
    }
    startTransition(async () => {
      const result = await resetPassword({ token: token ?? "", newPassword: values.newPassword ?? "" });
      if (result.ok) {
        setDone(true);
        return;
      }
      setErrors(fieldErrors(result.error));
      setFormError(result.error.message);
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <TextField
        name="newPassword"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters."
        required
        minLength={10}
        maxLength={128}
        error={errors.newPassword}
      />
      <TextField name="confirmPassword" label="Repeat the new password" type="password" autoComplete="new-password" required error={errors.confirmPassword} />
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
