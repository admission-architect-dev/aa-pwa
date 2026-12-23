"use client";

import { type FormEvent, useCallback, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { useFormErrors } from "@/components/forms/use-form-errors";
import { SelectField } from "@/components/forms/select-field";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { fieldErrors, formValues } from "@/features/auth/components/field-errors";
import { TurnstileWidget } from "@/features/auth/components/turnstile-widget";

import { LEAD_DESTINATIONS } from "../constants/lead.constants";
import { joinWaitlist } from "../server/actions";
import { ConsentFields, currentUtm } from "./lead-form-parts";

/** The short launch waitlist form. Its security check loads once someone starts filling it in. */
export function WaitlistForm() {
  const [pending, startTransition] = useTransition();
  const { formRef, errors, formError, showErrors, fieldEvents } = useFormErrors();
  const [sent, setSent] = useState(false);
  const [started, setStarted] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const onToken = useCallback((token: string | null) => setCaptchaToken(token), []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    const utm = currentUtm();
    startTransition(async () => {
      const result = await joinWaitlist({
        name: values.name ?? "",
        email: values.email ?? "",
        destination: values.destination ?? "",
        contactConsent: values.contactConsent === "on",
        marketingConsent: values.marketingConsent === "on",
        ...(utm ? { utm } : {}),
        turnstileToken: captchaToken ?? "",
      });
      setCaptchaToken(null);
      setCaptchaRound((round) => round + 1);
      if (result.ok) {
        setSent(true);
        return;
      }
      const fields = fieldErrors(result.error);
      delete fields.turnstileToken;
      showErrors(fields, Object.keys(fields).length > 0 ? "Check the highlighted fields." : result.error.message);
    });
  }

  if (sent) {
    return (
      <FormAlert tone="success">
        <p className="font-semibold">You&apos;re on the list</p>
        <p className="mt-1">Check your email for a confirmation.</p>
      </FormAlert>
    );
  }

  return (
    <form method="post" ref={formRef} {...fieldEvents} onSubmit={onSubmit} onFocusCapture={() => setStarted(true)} noValidate className="flex flex-col gap-4">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <TextField name="name" label="Full name" autoComplete="name" required maxLength={100} error={errors.name} />
      <TextField name="email" label="Email" type="email" autoComplete="email" required maxLength={254} error={errors.email} />
      <SelectField name="destination" label="Where do you want to study?" options={LEAD_DESTINATIONS} placeholder="Choose a destination" required error={errors.destination} />
      <ConsentFields idPrefix="waitlist" error={errors.contactConsent} />
      {started ? <TurnstileWidget key={captchaRound} onToken={onToken} /> : null}
      <div>
        <Button type="submit" size="lg" disabled={pending || !captchaToken}>
          {pending ? "Joining…" : "Join the waitlist"}
        </Button>
      </div>
    </form>
  );
}
