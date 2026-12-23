"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { useFormErrors } from "@/components/forms/use-form-errors";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { finishAccount } from "@/features/auth/server/actions";

import { fieldErrors, formValues } from "./field-errors";

type FinishAccountFormProps = {
  /** The name Google gave us; the person can correct it. */
  defaultName: string;
};

/** AUTH-04 / SRD 3.3 step 1: what a Google sign-up still needs to give. The server re-validates everything. */
export function FinishAccountForm({ defaultName }: FinishAccountFormProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { formRef, errors, formError, showErrors, fieldEvents } = useFormErrors();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    startTransition(async () => {
      const result = await finishAccount({
        name: values.name ?? "",
        dateOfBirth: values.dateOfBirth ?? "",
        countryCode: values.countryCode ?? "",
        acceptTerms: values.acceptTerms === "on",
      });
      if (result.ok) {
        router.push(result.data.home);
        router.refresh();
        return;
      }
      showErrors(fieldErrors(result.error), result.error.details.length > 0 ? "Check the highlighted fields." : result.error.message);
    });
  }

  return (
    <form method="post" ref={formRef} {...fieldEvents} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <TextField name="name" label="Full name" autoComplete="name" required maxLength={100} defaultValue={defaultName} error={errors.name} />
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
        {pending ? "Saving…" : "Finish"}
      </Button>
    </form>
  );
}
