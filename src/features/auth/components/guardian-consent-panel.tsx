"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { useFormErrors } from "@/components/forms/use-form-errors";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { approveGuardianConsent, declineGuardianConsent, guardianInviteInfo } from "@/features/auth/server/actions";

import { fieldErrors, formValues } from "./field-errors";

type Info = { studentFirstName: string; guardianEmail: string; accountExists: boolean };

/**
 * AUTH-08: what the guardian sees from the emailed link. New guardians create a
 * Parent account here (the link confirms their email); existing ones sign in first.
 */
export function GuardianConsentPanel({ token }: { token: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [info, setInfo] = useState<Info | null>(null);
  const [done, setDone] = useState<"approved" | "declined" | null>(null);
  const { formRef, errors, formError, setFormError, showErrors, fieldEvents } = useFormErrors();

  useEffect(() => {
    startTransition(async () => {
      const result = await guardianInviteInfo({ token });
      if (result.ok) setInfo(result.data);
      else setFormError(result.error.message);
    });
  }, [token, setFormError]);

  function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    startTransition(async () => {
      const newAccount = info?.accountExists
        ? undefined
        : {
            name: values.name ?? "",
            password: values.password ?? "",
            dateOfBirth: values.dateOfBirth ?? "",
            countryCode: values.countryCode ?? "",
            acceptTerms: values.acceptTerms === "on",
          };
      const result = await approveGuardianConsent(newAccount ? { token, newAccount } : { token });
      if (result.ok) {
        setDone("approved");
        router.refresh();
        return;
      }
      // Field names come back as "newAccount.name"; the form uses the short ones.
      const fields = Object.fromEntries(Object.entries(fieldErrors(result.error)).map(([key, value]) => [key.replace(/^newAccount\./, ""), value]));
      showErrors(fields, result.error.details.length > 0 && !fields.token ? "Check the highlighted fields." : result.error.message);
    });
  }

  function decline() {
    startTransition(async () => {
      const result = await declineGuardianConsent({ token });
      if (result.ok) setDone("declined");
      else setFormError(result.error.message);
    });
  }

  if (done === "approved") {
    return (
      <div className="flex flex-col gap-5">
        <FormAlert tone="success">Thank you. {info?.studentFirstName ?? "The student"}&apos;s account is approved and they&apos;ve been told by email.</FormAlert>
        <Link href="/dashboard">Go to your account</Link>
      </div>
    );
  }
  if (done === "declined") return <FormAlert tone="success">You declined. We&apos;ve let the student know.</FormAlert>;
  if (!info) return formError ? <FormAlert tone="error">{formError}</FormAlert> : <p className="text-ink-muted">Loading…</p>;

  return (
    <form method="post" ref={formRef} {...fieldEvents} onSubmit={approve} noValidate className="flex flex-col gap-5">
      <p className="text-ink">
        <strong>{info.studentFirstName}</strong> is under 18 and asked you to approve their account. Once you approve, they can pay for services,
        upload documents, book sessions and join internships. You&apos;ll have a Parent account to follow their progress.
      </p>
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      {info.accountExists ? (
        <FormAlert tone="success">
          There&apos;s already an account for <strong>{info.guardianEmail}</strong>. If you aren&apos;t signed in as it, <Link href="/login">log in</Link>{" "}
          and open the link from the email again.
        </FormAlert>
      ) : (
        <>
          <p className="text-sm text-ink-muted">
            Create your Parent account for <strong>{info.guardianEmail}</strong>:
          </p>
          <TextField name="name" label="Your full name" autoComplete="name" required maxLength={100} error={errors.name} />
          <TextField name="password" label="Password" type="password" autoComplete="new-password" hint="At least 10 characters." required minLength={10} maxLength={128} error={errors.password} />
          <DateField name="dateOfBirth" label="Your date of birth" autoComplete="bday" required years={{ from: new Date().getFullYear() - 100, to: new Date().getFullYear() }} error={errors.dateOfBirth} />
          <TextField name="countryCode" label="Country of residence" hint="2-letter code, for example PK or GB." autoComplete="country" required maxLength={2} error={errors.countryCode} />
          <div className="flex flex-col gap-1.5">
            <label className="flex items-start gap-3 text-sm text-ink">
              <input type="checkbox" name="acceptTerms" aria-invalid={errors.acceptTerms ? true : undefined} className="mt-0.5 size-5 accent-brand" />
              <span>
                I accept the <Link href="/terms">Terms of Use</Link> and <Link href="/privacy">Privacy Policy</Link>.
              </span>
            </label>
            {errors.acceptTerms ? <p className="text-sm font-medium text-danger">{errors.acceptTerms}</p> : null}
          </div>
        </>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Saving…" : "I approve"}
      </Button>
      <Button type="button" variant="ghost" onClick={decline} disabled={pending}>
        I don&apos;t approve
      </Button>
    </form>
  );
}
