"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/time/format-date";

import { setPracticeTestCheck } from "../server/actions";

type Check = { name: string; qualification: string; checkedOn: string };

/** Records that a teacher checked the test, or takes it back. The checker's name is for staff only. */
export function PracticeTestCheck({ formId, check }: { formId: string; check: Check | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const save = (value: Check | null) =>
    startTransition(async () => {
      const result = await setPracticeTestCheck({ formId, check: value });
      if (!result.ok) return setError(result.error.details[0]?.message ?? result.error.message);
      setError(null);
      setOpen(false);
      router.refresh();
    });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const [name, qualification, checkedOn] = ["name", "qualification", "checkedOn"].map((key) => String(data.get(key) ?? "").trim());
    if (!name || !qualification || !checkedOn) return setError("Fill in the name, qualification and date.");
    save({ name, qualification, checkedOn });
  }

  return (
    <section aria-labelledby="teacher-check" className="rounded-card border border-line bg-surface p-5">
      <h2 id="teacher-check" className="text-lg font-bold">Teacher check</h2>
      {check ? (
        <p className="mt-1">Checked by <strong>{check.name}</strong> ({check.qualification}) on {formatDate(check.checkedOn)}. Students no longer see the beta label, and they never see this name.</p>
      ) : (
        <p className="mt-1 text-ink-muted">When a teacher has checked every question and answer, record it here. Students then stop seeing the beta label. The test still gives no official score.</p>
      )}
      {error ? <div className="mt-3"><FormAlert tone="error">{error}</FormAlert></div> : null}
      {!open ? (
        <div className="mt-4"><Button variant="secondary" onClick={() => setOpen(true)}>{check ? "Undo the check" : "Mark as checked"}</Button></div>
      ) : check ? (
        <div role="alertdialog" aria-labelledby="undo-check" className="mt-4 rounded-card border border-line-strong p-4">
          <p id="undo-check" className="font-semibold">Undo the check? Students will see the beta label again.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => save(null)}>{pending ? "Saving…" : "Yes, undo it"}</Button>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <form method="post" onSubmit={submit} className="mt-4 flex max-w-xl flex-col gap-4">
          <label className={LABEL_CLASS}>Checker&apos;s name<input name="name" required maxLength={120} autoComplete="off" className={inputClassName()} /></label>
          <label className={LABEL_CLASS}>Their qualification<input name="qualification" required maxLength={200} autoComplete="off" className={inputClassName()} /></label>
          <DateField name="checkedOn" label="Date checked" required years={{ from: 2026, to: new Date().getFullYear() }} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save the check"}</Button>
            <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </section>
  );
}
