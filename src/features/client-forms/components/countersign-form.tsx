"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { TextField } from "@/components/forms/text-field";
import { useFormErrors } from "@/components/forms/use-form-errors";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";

import { countersignClientForm, signClientFormAsGuardian } from "../server/actions";
import { EMPTY_SIGNATURE, SignatureField, type SignatureValue } from "./signature-field";

/** R100: a parent or guardian (student under 18), or Admission Architect staff, signs after the student. */
export function CountersignForm({ formId, as }: { formId: string; as: "guardian" | "staff" }) {
  const router = useRouter();
  const [signature, setSignature] = useState<SignatureValue>(EMPTY_SIGNATURE);
  const [title, setTitle] = useState("");
  const { formRef, errors, formError, showErrors, fieldEvents } = useFormErrors();
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const payload = { formId, signature: { ...signature, strokes: signature.method === "drawn" ? signature.strokes : [] } };
      const result = as === "staff" ? await countersignClientForm({ ...payload, title }) : await signClientFormAsGuardian(payload);
      if (result.ok) {
        setDone(true);
        router.refresh();
        return;
      }
      showErrors(fieldErrors(result.error), result.error.details.length > 0 ? "Check the highlighted answers." : result.error.message);
    });
  }

  if (done) return <FormAlert tone="success">Signed. The signed copy is ready below once every signature is in.</FormAlert>;

  return (
    <form method="post" ref={formRef} {...fieldEvents} onSubmit={onSubmit} noValidate className="flex flex-col gap-6 rounded-card border border-line bg-surface p-5">
      <h2 className="text-lg font-bold">{as === "staff" ? "Countersign for Admission Architect" : "Sign as parent or guardian"}</h2>
      {formError ? <FormAlert tone="error">{formError}</FormAlert> : null}
      {as === "staff" ? (
        <TextField name="title" label="Your job title" required maxLength={80} value={title} onChange={(event) => setTitle(event.currentTarget.value)} error={errors.title} />
      ) : null}
      <SignatureField idPrefix={as} value={signature} onChange={setSignature} errors={errors} />
      <div>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Signing…" : "Sign the form"}
        </Button>
      </div>
    </form>
  );
}
