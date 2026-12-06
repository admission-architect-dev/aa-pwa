"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { GUIDE_AUDIENCE_KEYS, GUIDE_AUDIENCES } from "../help-content";
import { completeWalkthrough, saveTip } from "../server/actions";

/** HELP-03: a small "?" that shows a plain explanation of a confusing term. */
export function TipToggle({ label, text }: { label: string; text: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={`What is ${label}?`}
        onClick={() => setOpen((value) => !value)}
        className="group -my-2.5 inline-flex size-11 items-center justify-center rounded-full align-middle"
      >
        <span aria-hidden="true" className="inline-flex size-6 items-center justify-center rounded-full border border-line-strong text-xs font-semibold text-ink-muted group-hover:bg-brand-soft">
          ?
        </span>
      </button>
      {open ? (
        <span id={id} role="note" className="mt-1 max-w-sm rounded-lg border border-line bg-surface p-3 text-sm font-normal text-ink shadow-sm">
          {text}
        </span>
      ) : null}
    </span>
  );
}

/** HELP-03: first-login walkthrough; also opened from Help to replay. */
export function Walkthrough({ steps, startOpen }: { steps: { title: string; text: string; href: string }[]; startOpen: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [index, setIndex] = useState(0);
  const [, startTransition] = useTransition();
  const step = steps[index];
  const finish = () => {
    setOpen(false);
    setIndex(0);
    startTransition(async () => {
      await completeWalkthrough({});
      router.refresh();
    });
  };
  if (!open || !step) {
    return startOpen ? null : (
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        Replay the quick tour
      </Button>
    );
  }
  return (
    <section aria-label="Quick tour" className="rounded-card border border-brand/40 bg-brand-soft p-4">
      <p className="text-sm text-ink-muted">
        Quick tour · {index + 1} of {steps.length}
      </p>
      <h2 className="mt-1 text-lg font-semibold">{step.title}</h2>
      <p className="mt-1">{step.text}</p>
      <p className="mt-1 text-sm">
        <Link href={step.href} className="inline-flex min-h-11 items-center font-bold text-link underline">
          Go there
        </Link>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {index < steps.length - 1 ? (
          <Button type="button" onClick={() => setIndex(index + 1)}>
            Next
          </Button>
        ) : (
          <Button type="button" onClick={finish}>
            Done
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={finish}>
          Skip the tour
        </Button>
      </div>
    </section>
  );
}

/** HELP-01: upload a new guide version (PDF) for an audience, optionally for one task. */
export function GuideUploadForm() {
  const router = useRouter();
  const [alert, setAlert] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return setAlert({ tone: "error", text: "Choose a PDF." });
    const query = new URLSearchParams({ audience: String(form.get("audience")), title: String(form.get("title") ?? "").trim(), version: String(form.get("version") ?? "").trim(), appVersion: String(form.get("appVersion") ?? "").trim() });
    const task = String(form.get("task") ?? "").trim();
    if (task) query.set("task", task);
    startTransition(async () => {
      const response = await fetch(`/api/v1/help/guides?${query.toString()}`, { method: "POST", body: file, headers: { "Content-Type": "application/pdf" } });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: { message?: string; details?: { message: string }[] } } | null;
        return setAlert({ tone: "error", text: body?.error?.details?.[0]?.message ?? body?.error?.message ?? "Upload failed." });
      }
      element.reset();
      setAlert({ tone: "success", text: "Uploaded. It's now the version people see; the previous one is archived." });
      router.refresh();
    });
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2">
      {alert ? (
        <div className="sm:col-span-2">
          <FormAlert tone={alert.tone}>{alert.text}</FormAlert>
        </div>
      ) : null}
      <label className={LABEL_CLASS}>
        For
        <select name="audience" defaultValue="student" className={inputClassName()}>
          {GUIDE_AUDIENCE_KEYS.map((key) => (
            <option key={key} value={key}>
              {GUIDE_AUDIENCES[key]}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        Task <span className="font-normal text-ink-muted">(empty = full guide; e.g. upload-documents)</span>
        <input name="task" className={inputClassName()} />
      </label>
      <label className={LABEL_CLASS}>
        Title
        <input name="title" placeholder="Student guide" className={inputClassName()} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL_CLASS}>
          Guide version
          <input name="version" placeholder="1.0" className={inputClassName()} />
        </label>
        <label className={LABEL_CLASS}>
          App release
          <input name="appVersion" placeholder="2026.12.1" className={inputClassName()} />
        </label>
      </div>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>
        PDF (up to 20 MB)
        <input name="file" type="file" accept="application/pdf" className="text-sm" />
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Uploading…" : "Upload guide"}
        </Button>
      </div>
    </form>
  );
}

export function TipEditor({ tipKey, label, text }: { tipKey: string; label: string; text: string }) {
  const [value, setValue] = useState(text);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
      <label className={LABEL_CLASS}>
        {label} <span className="font-normal text-ink-muted">({tipKey})</span>
        <textarea rows={3} maxLength={600} value={value} onChange={(event) => setValue(event.target.value)} className={`${inputClassName()} py-2`} />
      </label>
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await saveTip({ key: tipKey, text: value });
              setMessage(result.ok ? "Saved." : result.error.message);
            })
          }
        >
          Save tip
        </Button>
        {message ? <span className="text-sm">{message}</span> : null}
      </div>
    </div>
  );
}
