"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";

import { COUNTRY_NAMES, LEVEL_LABELS, LEVELS, type Level } from "../constants/university.constants";
import { previewCatalogueVisibility, startCatalogueVisibility, stepCatalogueVisibility } from "../server/actions";
import type { VisibilityProgress } from "../server/catalogue-visibility";
import type { VisibilityPreview } from "../server/catalogue-visibility-batch";

const count = (value: number) => value.toLocaleString("en-GB", { maximumFractionDigits: 0 });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the confirm button will do, in words. */
export function visibilitySummary(preview: VisibilityPreview): string {
  const scope = `${preview.level ? `${LEVEL_LABELS[preview.level]} courses` : "courses"} in ${COUNTRY_NAMES[preview.country] ?? preview.country}`;
  if (preview.courses === 0) return `Nothing to change: all ${count(preview.alreadyThere)} ${scope} are already ${preview.active ? "shown to" : "hidden from"} students.`;
  const universities =
    preview.active && preview.universitiesToSwitchOn > 0
      ? `, and switch on ${count(preview.universitiesToSwitchOn)} universit${preview.universitiesToSwitchOn === 1 ? "y" : "ies"} so their courses can show`
      : "";
  return `This will ${preview.active ? "show" : "hide"} ${count(preview.courses)} ${scope}${preview.active ? " to students" : " from students"}${universities}. ${count(preview.alreadyThere)} ${preview.active ? "already show" : "are already hidden"}.`;
}

/** Admin → Universities → Show to students: country (and level) → preview count → confirm, run in batches. */
export function CatalogueVisibility({ countries, backHref }: { countries: string[]; backHref: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<VisibilityPreview | null>(null);
  const [progress, setProgress] = useState<VisibilityProgress | null>(null);
  const [alert, setAlert] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function onPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const level = String(form.get("level") ?? "");
    const selection = { country: String(form.get("country") ?? ""), level: level ? (level as Level) : null, active: form.get("active") === "show" };
    setAlert(null);
    setProgress(null);
    startTransition(async () => {
      const result = await previewCatalogueVisibility(selection);
      if (!result.ok) return setAlert({ tone: "error", text: result.error.message });
      setPreview(result.data);
    });
  }

  function onConfirm(selected: VisibilityPreview) {
    setAlert(null);
    startTransition(async () => {
      const started = await startCatalogueVisibility({ country: selected.country, level: selected.level, active: selected.active });
      if (!started.ok) return setAlert({ tone: "error", text: started.error.message });
      setProgress(started.data);
      for (let call = 0; call < 2_000; call += 1) {
        const step = await stepCatalogueVisibility({ jobId: started.data.jobId });
        if (!step.ok) return setAlert({ tone: "error", text: `${step.error.message} Courses already changed stay changed: preview and confirm again to finish.` });
        setProgress(step.data);
        if (step.data.status === "done") {
          setPreview(null);
          const universities = step.data.universitiesSwitchedOn > 0 ? `; ${count(step.data.universitiesSwitchedOn)} universities switched on` : "";
          setAlert({ tone: "success", text: `Done: ${count(step.data.done)} course${step.data.done === 1 ? "" : "s"} ${selected.active ? "shown to" : "hidden from"} students${universities}.` });
          router.refresh();
          return;
        }
        if (step.data.busy) await wait(1_000);
      }
    });
  }

  const running = progress?.status === "running";
  return (
    <div className="mt-6 flex flex-col gap-6">
      <form method="post" onSubmit={onPreview} className="flex flex-wrap items-end gap-4 rounded-card border border-line bg-surface p-5">
        <label className={LABEL_CLASS}>
          Country
          <select name="country" required defaultValue={countries[0]} className={inputClassName()} disabled={pending}>
            {countries.map((code) => (
              <option key={code} value={code}>
                {COUNTRY_NAMES[code] ?? code}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Level
          <select name="level" defaultValue="" className={inputClassName()} disabled={pending}>
            <option value="">All levels</option>
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                {LEVEL_LABELS[level]}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="flex flex-col gap-1">
          <legend className={LABEL_CLASS}>Change</legend>
          <div className="flex flex-wrap gap-4">
            <label className="flex min-h-11 items-center gap-2">
              <input type="radio" name="active" value="show" defaultChecked disabled={pending} /> Show to students
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input type="radio" name="active" value="hide" disabled={pending} /> Hide from students
            </label>
          </div>
        </fieldset>
        <Button type="submit" variant="secondary" disabled={pending || countries.length === 0}>
          Preview
        </Button>
      </form>
      {countries.length === 0 ? <p className="text-ink-muted">No courses yet: import a catalogue first.</p> : null}

      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}

      {preview ? (
        <section aria-labelledby="visibility-preview" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
          <h2 id="visibility-preview" className="text-lg font-semibold">
            Preview
          </h2>
          <p>{visibilitySummary(preview)}</p>
          <p className="text-sm text-ink-muted">A course without a confirmed fee shows &ldquo;Fee not listed yet: check current fee&rdquo; with a link to its course page.</p>
          {running && progress ? (
            <div className="flex flex-col gap-1" role="status" aria-live="polite">
              <progress max={Math.max(progress.total, 1)} value={progress.done} className="h-3 w-full max-w-xl" aria-label="Bulk change progress" />
              <span className="text-sm text-ink-muted">
                {count(progress.done)} of {count(progress.total)} courses changed
              </span>
            </div>
          ) : preview.courses > 0 ? (
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => onConfirm(preview)} disabled={pending}>
                {preview.active ? `Show ${count(preview.courses)} courses` : `Hide ${count(preview.courses)} courses`}
              </Button>
              <Button variant="secondary" onClick={() => setPreview(null)} disabled={pending}>
                Cancel
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      <p>
        <Link href={backHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-link underline">
          ← All universities
        </Link>
      </p>
    </div>
  );
}
