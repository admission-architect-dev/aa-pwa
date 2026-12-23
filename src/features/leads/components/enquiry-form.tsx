"use client";

import { type FormEvent, useCallback, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { useFormErrors } from "@/components/forms/use-form-errors";
import { SelectField } from "@/components/forms/select-field";
import { TextField } from "@/components/forms/text-field";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { fieldErrors, formValues } from "@/features/auth/components/field-errors";
import { TurnstileWidget } from "@/features/auth/components/turnstile-widget";

import { LEAD_DESTINATIONS, LEAD_LEVELS } from "../constants/lead.constants";
import { submitEnquiry } from "../server/actions";
import { ConsentFields, currentUtm } from "./lead-form-parts";

/** LEAD-01 enquiry form. The server re-validates everything. */
export function EnquiryForm() {
  const [pending, startTransition] = useTransition();
  const { formRef, errors, formError, showErrors, fieldEvents } = useFormErrors();
  const [sent, setSent] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaRound, setCaptchaRound] = useState(0);
  const onToken = useCallback((token: string | null) => setCaptchaToken(token), []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    const utm = currentUtm();
    startTransition(async () => {
      const result = await submitEnquiry({
        name: values.name ?? "",
        email: values.email ?? "",
        phone: values.phone ?? "",
        destination: values.destination ?? "",
        level: values.level ?? "",
        message: values.message ?? "",
        contactConsent: values.contactConsent === "on",
        marketingConsent: values.marketingConsent === "on",
        ...(utm ? { utm } : {}),
        turnstileToken: captchaToken ?? "",
      });
      // Each security-check token works once.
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
        <p className="font-semibold">Thanks, we&apos;ve got your enquiry</p>
        <p className="mt-1">A counsellor will reply within 24 hours. Check your email for a confirmation.</p>
      </FormAlert>
    );
  }

  return (
    <form method="post" ref={formRef} {...fieldEvents} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField name="name" label="Full name" autoComplete="name" required maxLength={100} error={errors.name} />
        <TextField name="email" label="Email" type="email" autoComplete="email" required maxLength={254} error={errors.email} />
        <TextField name="phone" label="Phone (optional)" type="tel" autoComplete="tel" hint="With country code, e.g. +923001234567" maxLength={16} error={errors.phone} className="sm:col-span-2" />
        <SelectField name="destination" label="Where do you want to study?" options={LEAD_DESTINATIONS} placeholder="Choose a destination" required error={errors.destination} />
        <SelectField name="level" label="Study level" options={LEAD_LEVELS} placeholder="Choose a level" required error={errors.level} />
      </div>
      <TextareaField name="message" label="How can we help?" rows={5} required maxLength={2000} error={errors.message} />
      <ConsentFields idPrefix="enquiry" error={errors.contactConsent} />
      <TurnstileWidget key={captchaRound} onToken={onToken} />
      <div>
        <Button type="submit" size="lg" disabled={pending || !captchaToken}>
          {pending ? "Sending…" : "Send enquiry"}
        </Button>
      </div>
    </form>
  );
}
