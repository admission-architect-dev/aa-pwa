"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";

import type { ServiceType } from "../service-types";
import { acceptServiceQuote, addServiceMessage, cancelServiceRequest, quoteServiceRequest, setServiceRequestStatus, submitServiceRequest } from "../server/actions";

type Message = { tone: "error" | "success"; text: string } | null;

/** Renders a service type's form from its definition (SVC-04); the server validates with the same definition. */
export function ServiceRequestForm({ type }: { type: ServiceType }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<Message>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data: Record<string, string | number> = {};
    for (const item of type.fields) {
      const value = String(form.get(item.name) ?? "");
      if (value === "" && !item.required) continue;
      data[item.name] = item.kind === "number" && value !== "" ? Number(value) : value;
    }
    startTransition(async () => {
      const result = await submitServiceRequest({ typeKey: type.key, data });
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setMessage({ tone: "error", text: result.error.message });
        return;
      }
      router.push(`/services/${result.data.requestId}`);
    });
  }
  return (
    <form method="post" onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2" noValidate>
      {message ? <div className="sm:col-span-2"><FormAlert tone={message.tone}>{message.text}</FormAlert></div> : null}
      {type.fields.map((item) => (
        item.kind === "date" ? (
          <DateField
            key={item.name}
            name={item.name}
            label={
              <>
                {item.label}
                {!item.required ? <span className="font-normal text-ink-muted"> (optional)</span> : null}
              </>
            }
            error={errors[item.name]}
          />
        ) : (
        <label key={item.name} className={`${LABEL_CLASS} ${item.kind === "textarea" ? "sm:col-span-2" : ""}`}>
          {item.label}
          {!item.required ? <span className="font-normal text-ink-muted"> (optional)</span> : null}
          {item.kind === "select" ? (
            <select name={item.name} defaultValue="" className={inputClassName(Boolean(errors[item.name]))}>
              <option value="" disabled>Choose…</option>
              {item.options.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          ) : item.kind === "textarea" ? (
            <textarea name={item.name} rows={3} maxLength={item.maxLength ?? 2000} className={`${inputClassName(Boolean(errors[item.name]))} py-2`} />
          ) : (
            <input
              name={item.name}
              type={item.kind === "time" ? "time" : item.kind === "number" ? "number" : "text"}
              min={item.kind === "number" ? (item.min ?? undefined) : undefined}
              max={item.kind === "number" ? (item.max ?? undefined) : undefined}
              placeholder={item.kind === "flight" ? "EK001" : undefined}
              className={inputClassName(Boolean(errors[item.name]))}
            />
          )}
          {errors[item.name] ? <span className={ERROR_CLASS}>{errors[item.name]}</span> : null}
        </label>
        )
      ))}
      <div className="sm:col-span-2"><Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send request"}</Button></div>
    </form>
  );
}

function useAction() {
  const router = useRouter();
  const [message, setMessage] = useState<Message>(null);
  const [pending, startTransition] = useTransition();
  const run = (work: () => Promise<{ ok: true } | { ok: false; error: { message: string; details: { message: string }[] } }>, success: string | null, after?: () => void) =>
    startTransition(async () => {
      const result = await work();
      if (!result.ok) return setMessage({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
      if (success) setMessage({ tone: "success", text: success });
      after?.();
      router.refresh();
    });
  return { message, pending, run, router };
}

export function AcceptQuoteButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex flex-col gap-1">
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await acceptServiceQuote({ requestId });
            if (!result.ok) return setError(result.error.message);
            router.push(result.data.redirectUrl);
          })
        }
      >
        Accept and pay
      </Button>
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </span>
  );
}

export function CancelRequestButton({ requestId }: { requestId: string }) {
  const { message, pending, run } = useAction();
  return (
    <span className="inline-flex flex-col gap-1">
      <Button variant="ghost" disabled={pending} onClick={() => run(() => cancelServiceRequest({ requestId }), null)}>Cancel request</Button>
      {message ? <span className="text-sm text-danger">{message.text}</span> : null}
    </span>
  );
}

export function MessageForm({ requestId }: { requestId: string }) {
  const { message, pending, run } = useAction();
  return (
    <form
      method="post"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        run(() => addServiceMessage({ requestId, text: String(new FormData(form).get("text") ?? "") }), null, () => form.reset());
      }}
      className="flex flex-col gap-2"
    >
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      <label className={LABEL_CLASS}>Message<textarea name="text" required maxLength={2000} rows={3} className={`${inputClassName()} py-2`} /></label>
      <div><Button type="submit" variant="secondary" disabled={pending}>Send</Button></div>
    </form>
  );
}

export function QuoteForm({ requestId }: { requestId: string }) {
  const { message, pending, run } = useAction();
  return (
    <form
      method="post"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        run(() => quoteServiceRequest({ requestId, amount: String(data.get("amount") ?? ""), currency: String(data.get("currency") ?? "PKR"), note: String(data.get("note") ?? "") }), "Quote sent. It's valid for 72 hours.");
      }}
      className="flex flex-wrap items-end gap-2"
    >
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      <label className={LABEL_CLASS}>Price<input name="amount" inputMode="decimal" required className={`${inputClassName()} w-32`} /></label>
      <label className={LABEL_CLASS}>Currency<select name="currency" className={inputClassName()}><option>PKR</option><option>USD</option><option>GBP</option></select></label>
      <label className={LABEL_CLASS}>Note<input name="note" maxLength={1000} className={inputClassName()} /></label>
      <Button type="submit" disabled={pending}>Send quote</Button>
    </form>
  );
}

export function StaffStatusButtons({ requestId, status, chargeable }: { requestId: string; status: string; chargeable: boolean }) {
  const { message, pending, run } = useAction();
  const canStart = chargeable ? status === "paid" : status === "submitted";
  return (
    <div className="flex flex-col gap-2">
      {message ? <FormAlert tone={message.tone}>{message.text}</FormAlert> : null}
      <div className="flex flex-wrap gap-2">
        {canStart ? <Button disabled={pending} onClick={() => run(() => setServiceRequestStatus({ requestId, status: "in_progress" }), "Started.")}>Start work</Button> : null}
        {status === "in_progress" ? <Button disabled={pending} onClick={() => run(() => setServiceRequestStatus({ requestId, status: "completed" }), "Completed.")}>Mark completed</Button> : null}
        {!["completed", "cancelled"].includes(status) ? <Button variant="ghost" disabled={pending} onClick={() => run(() => setServiceRequestStatus({ requestId, status: "cancelled" }), "Cancelled.")}>Cancel</Button> : null}
      </div>
      {status === "paid" || status === "in_progress" ? <p className="text-sm text-ink-muted">If you cancel a paid request, refund it from Payments too.</p> : null}
    </div>
  );
}
