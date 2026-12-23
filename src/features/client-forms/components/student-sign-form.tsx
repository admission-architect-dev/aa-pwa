"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { ERROR_CLASS } from "@/components/forms/field-styles";
import { TextField } from "@/components/forms/text-field";
import { useFormErrors } from "@/components/forms/use-form-errors";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";

import { signClientForm } from "../server/actions";
import { type ClientFormTemplate, fieldsFor } from "../templates";
import { FormTerms, WithPlaceholders } from "./client-form-document";
import { EMPTY_SIGNATURE, SignatureField, type SignatureValue } from "./signature-field";

/** R100: the student fills in the form, reads the terms, ticks the boxes and signs. */
export function StudentSignForm({ template, minor, initialValues }: { template: ClientFormTemplate; minor: boolean; initialValues: Record<string, string> }) {
  const router = useRouter();
  const fields = fieldsFor(template, minor);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, initialValues[f.key] ?? ""])));
  const [choice, setChoice] = useState<{ key: string; detail: string }>({ key: "", detail: "" });
  const [consents, setConsents] = useState<Record<string, boolean>>(() => Object.fromEntries(template.consents.map((c) => [c.key, false])));
  const [signature, setSignature] = useState<SignatureValue>({ ...EMPTY_SIGNATURE, name: initialValues.studentName ?? "" });
  const { formRef, errors, formError, showErrors, fieldEvents } = useFormErrors();
  const [pending, startTransition] = useTransition();
  const option = template.choice?.options.find((o) => o.key === choice.key);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await signClientForm({
        templateKey: template.key,
        templateVersion: template.version,
        values,
        choice: template.choice ? choice : null,
        consents,
        signature: { ...signature, strokes: signature.method === "drawn" ? signature.strokes : [] },
      });
      if (result.ok) {
        router.push(`/documents/forms/signed/${result.data.formId}`);
        return;
      }
      showErrors(fieldErrors(result.error), result.error.details.length > 0 ? "Check the highlighted answers." : result.error.message);
    });
  }

  return (
    <form method="post" ref={formRef} {...fieldEvents} onSubmit={onSubmit} noValidate className="flex flex-col gap-10">
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      <p className="max-w-prose text-ink">
        <WithPlaceholders text={template.intro} placeholders={template.toBeConfirmed} />
      </p>

      <section aria-labelledby="sign-details" className="flex flex-col gap-4">
        <h2 id="sign-details" className="text-lg font-bold">
          Your details
        </h2>
        {minor ? <p className="max-w-prose text-ink-muted">Because you&apos;re under 18, your parent or guardian also signs this form from their own account.</p> : null}
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          {fields.map((field) => (
            <TextField
              key={field.key}
              name={`values.${field.key}`}
              label={field.label}
              type={field.input ?? "text"}
              required={field.required}
              maxLength={field.max}
              value={values[field.key] ?? ""}
              onChange={(event) => {
                const { value } = event.currentTarget;
                setValues((previous) => ({ ...previous, [field.key]: value }));
              }}
              error={errors[`values.${field.key}`]}
            />
          ))}
        </div>
      </section>

      {template.choice ? (
        <fieldset className="flex flex-col gap-3" aria-describedby={errors["choice.key"] ? "choice-error" : undefined}>
          <legend className="text-lg font-bold">{template.choice.heading}: choose one</legend>
          <div className="flex flex-col gap-3">
            {template.choice.options.map((o) => (
              <label key={o.key} className="flex items-start gap-3 rounded-card border border-line bg-surface p-4 has-[:checked]:border-brand">
                <input
                  type="radio"
                  name="choice.key"
                  required
                  checked={choice.key === o.key}
                  onChange={() => setChoice({ key: o.key, detail: "" })}
                  className="mt-0.5 size-5 shrink-0 accent-brand"
                />
                <span>
                  <span className="block font-semibold">
                    {o.label}: {o.fee}
                  </span>
                  <span className="block text-sm text-ink-muted">{o.payment}</span>
                </span>
              </label>
            ))}
          </div>
          {errors["choice.key"] ? <p id="choice-error" className={ERROR_CLASS}>{errors["choice.key"]}</p> : null}
          {option?.detailLabel ? (
            <TextField
              name="choice.detail"
              label={option.detailLabel}
              required
              maxLength={200}
              value={choice.detail}
              onChange={(event) => {
                const { value } = event.currentTarget;
                setChoice((previous) => ({ ...previous, detail: value }));
              }}
              error={errors["choice.detail"]}
            />
          ) : null}
          <p className="max-w-prose text-sm text-ink-muted">{template.choice.note}</p>
        </fieldset>
      ) : null}

      <section aria-labelledby="sign-terms" className="flex flex-col gap-4">
        <h2 id="sign-terms" className="text-lg font-bold">
          Read before signing
        </h2>
        <FormTerms template={template} />
      </section>

      <fieldset className="flex flex-col gap-4">
        <legend className="text-lg font-bold">Your consent</legend>
        {template.consents.map((consent) => {
          const name = `consents.${consent.key}`;
          return (
            <div key={consent.key} className="flex flex-col gap-1.5">
              <label className="flex items-start gap-3 text-ink">
                <input
                  type="checkbox"
                  name={name}
                  required={consent.required}
                  checked={consents[consent.key] ?? false}
                  onChange={(event) => {
                    const { checked } = event.currentTarget;
                    setConsents((previous) => ({ ...previous, [consent.key]: checked }));
                  }}
                  aria-invalid={errors[name] ? true : undefined}
                  aria-describedby={errors[name] ? `${name}-error` : undefined}
                  className="mt-0.5 size-5 shrink-0 accent-brand"
                />
                <span className="max-w-prose">
                  {consent.label} <span className="font-semibold">{consent.required ? "Required." : "Optional."}</span>
                </span>
              </label>
              {errors[name] ? (
                <p id={`${name}-error`} className={ERROR_CLASS}>
                  {errors[name]}
                </p>
              ) : null}
            </div>
          );
        })}
      </fieldset>

      <section aria-labelledby="sign-signature" className="flex flex-col gap-4">
        <h2 id="sign-signature" className="text-lg font-bold">
          Sign
        </h2>
        <SignatureField idPrefix="student" value={signature} onChange={setSignature} errors={errors} />
      </section>

      <div>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Signing…" : "Sign the form"}
        </Button>
        <p className="mt-2 max-w-prose text-sm text-ink-muted">After you sign, the form is locked. To change an answer, contact Admission Architect.</p>
      </div>
    </form>
  );
}
