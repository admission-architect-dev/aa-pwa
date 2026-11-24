"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { type BankItem, SCALE_LABELS } from "../riasec";
import { explainCareerReport, publishCareerTestBank, submitCareerTest, unlockCareerReport } from "../server/actions";

/** PSY-01: 42 statements on a 1–5 scale. The server scores them. */
export function CareerTestRunner({ bankVersion, items }: { bankVersion: string; items: BankItem[] }) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const answered = Object.keys(answers).length;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing = items.find((item) => answers[item.id] === undefined);
    if (missing) {
      setAlert(`Please answer every statement. Statement ${items.indexOf(missing) + 1} is still empty.`);
      document.getElementById(`item-${missing.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    startTransition(async () => {
      const result = await submitCareerTest({ bankVersion, answers });
      if (!result.ok) {
        setAlert(result.error.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">How much would you enjoy each activity? There are no right answers. It takes about 7 minutes.</p>
      <ol className="flex flex-col gap-3">
        {items.map((item, index) => (
          <li key={item.id} id={`item-${item.id}`} className="rounded-card border border-line bg-surface p-4">
            <fieldset>
              <legend className="font-semibold">
                {index + 1}. {item.text}
              </legend>
              <div className="mt-2 grid grid-cols-5 gap-1 text-center text-xs sm:text-sm">
                {SCALE_LABELS.map((label, value) => (
                  <label key={label} className={`flex min-h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 ${answers[item.id] === value + 1 ? "border-brand bg-brand-soft" : "border-line"}`}>
                    <input type="radio" name={item.id} value={value + 1} checked={answers[item.id] === value + 1} onChange={() => setAnswers((current) => ({ ...current, [item.id]: value + 1 }))} className="sr-only" />
                    <span aria-hidden="true" className="text-base font-semibold">
                      {value + 1}
                    </span>
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-line bg-canvas py-3">
        <span className="text-sm" aria-live="polite">
          {answered} of {items.length} answered
        </span>
        <Button type="submit" disabled={pending}>
          {pending ? "Scoring…" : "See my result"}
        </Button>
        {alert ? <FormAlert tone="error">{alert}</FormAlert> : null}
      </div>
    </form>
  );
}

export function ExplainButton({ resultId }: { resultId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await explainCareerReport({ resultId });
              if (!result.ok) setMessage(result.error.message);
              else router.refresh();
            })
          }
        >
          {pending ? "Writing…" : "Explain my result (AI)"}
        </Button>
      </div>
      {message ? <FormAlert tone="error">{message}</FormAlert> : null}
    </div>
  );
}

export function UnlockButton({ resultId }: { resultId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="secondary"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await unlockCareerReport({ resultId });
          if (result.ok) router.refresh();
        })
      }
    >
      Unlock the full report for this student
    </Button>
  );
}

/** Upload a new item bank version as JSON: [{ "id": "q01", "type": "R", "text": "…" }, …]. */
export function BankForm() {
  const router = useRouter();
  const [alert, setAlert] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    let items: unknown;
    try {
      items = JSON.parse(String(form.get("items") ?? ""));
    } catch {
      setAlert({ tone: "error", text: "The items aren't valid JSON." });
      return;
    }
    startTransition(async () => {
      const result = await publishCareerTestBank({ version: String(form.get("version") ?? "").trim(), note: String(form.get("note") ?? "").trim(), items: items as never });
      if (!result.ok) return setAlert({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
      setAlert({ tone: "success", text: "Published. New tests use this version." });
      router.refresh();
    });
  }
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={LABEL_CLASS}>
          Version name
          <input name="version" placeholder="validated-2026" className={inputClassName()} />
        </label>
        <label className={LABEL_CLASS}>
          Note
          <input name="note" placeholder="Bank from the earlier app, checked against its validation cases" className={inputClassName()} />
        </label>
      </div>
      <label className={LABEL_CLASS}>
        Items (JSON list of id, type R/I/A/S/E/C and text)
        <textarea name="items" rows={10} className={`${inputClassName()} py-2 font-mono text-sm`} />
      </label>
      <div>
        <Button type="submit" disabled={pending}>
          Publish this version
        </Button>
      </div>
    </form>
  );
}
