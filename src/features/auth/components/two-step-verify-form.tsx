"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { verifyMfa } from "@/features/auth/server/actions";

import { fieldErrors, formValues } from "./field-errors";

/** RBAC-04: the second step of an Admin/Super Admin sign-in. */
export function TwoStepVerifyForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [useRecovery, setUseRecovery] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    startTransition(async () => {
      const result = await verifyMfa({ ...(useRecovery ? { recoveryCode: values.recoveryCode ?? "" } : { code: values.code ?? "" }), next: new URLSearchParams(window.location.search).get("next") ?? undefined });
      if (result.ok) {
        router.push(result.data.home);
        router.refresh();
        return;
      }
      // Too many wrong codes or the 10 minutes ran out: the session is gone.
      if (result.error.code === "RATE_LIMITED" || result.error.code === "UNAUTHENTICATED") {
        router.replace("/login");
        return;
      }
      setErrors(fieldErrors(result.error));
      setFormError(result.error.details.length > 0 ? null : result.error.message);
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      {useRecovery ? (
        <TextField
          key="recoveryCode"
          name="recoveryCode"
          label="Recovery code"
          hint="One of the codes you saved when you set up two-step login. Each works once."
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          maxLength={20}
          error={errors.recoveryCode}
        />
      ) : (
        <TextField
          key="code"
          name="code"
          label="6-digit code"
          hint="Open your authenticator app and enter the code for Admission Architect."
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          required
          maxLength={7}
          error={errors.code}
        />
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Checking…" : "Continue"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        onClick={() => {
          setUseRecovery((value) => !value);
          setErrors({});
          setFormError(null);
        }}
      >
        {useRecovery ? "Use the code from my app instead" : "I can't use my app: use a recovery code"}
      </Button>
    </form>
  );
}
