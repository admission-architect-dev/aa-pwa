"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";
import { toMinor } from "@/features/payments/money";

import { COUNTRY_NAMES, ENTRY_ROUTE_LABELS, ENTRY_ROUTES, type EntryRoute, FEE_CURRENCIES, LEVEL_LABELS, LEVELS, MONTHS } from "../constants/university.constants";
import { SUBJECT_KEYS, SUBJECTS } from "../matching";
import { removeFavourite, removeShortlistItem, saveCourse, saveShortlistItem, saveUniversity } from "../server/actions";

type Alert = { tone: "error" | "success"; text: string } | null;

function Field({ label, name, error, optional, children }: { label: string; name: string; error?: string; optional?: boolean; children?: ReactNode }) {
  return (
    <label className={LABEL_CLASS}>
      <span>
        {label}
        {optional ? <span className="font-normal text-ink-muted"> (optional)</span> : null}
      </span>
      {children ?? <input name={name} className={inputClassName(Boolean(error))} />}
      {error ? <span className={ERROR_CLASS}>{error}</span> : null}
    </label>
  );
}

export type UniversityFormValues = {
  universityId?: string;
  name: string;
  country: string;
  city: string;
  website: string | null;
  rankings: { source: string; year: number; rank: number }[];
  internal: { notes: string; pathwayProvider: string | null; commissionPercent: number | null; partner: boolean };
  active: boolean;
};

/** SRD 4.6 step 1. Internal fields are labelled as never shown to students (UNI-03). */
export function UniversityForm({ initial, countries, basePath }: { initial?: UniversityFormValues; countries: string[]; basePath: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<Alert>(null);
  const [pending, startTransition] = useTransition();
  const ranking = initial?.rankings[0];

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const rank = text("rank");
    const commission = text("commissionPercent");
    startTransition(async () => {
      const result = await saveUniversity({
        ...(initial?.universityId ? { universityId: initial.universityId } : {}),
        name: text("name"),
        country: text("country"),
        city: text("city"),
        website: text("website") || null,
        rankings: rank ? [{ source: text("rankSource") || "QS", year: Number(text("rankYear")), rank: Number(rank) }] : [],
        internal: { notes: text("notes"), pathwayProvider: text("pathwayProvider") || null, commissionPercent: commission ? Number(commission) : null, partner: form.get("partner") === "on" },
        active: form.get("active") === "on",
      });
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setAlert({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
        return;
      }
      setErrors({});
      setAlert({ tone: "success", text: "Saved." });
      if (!initial?.universityId) router.push(`${basePath}/${result.data.universityId}`);
      else router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2">
      {alert ? (
        <div className="sm:col-span-2">
          <FormAlert tone={alert.tone}>{alert.text}</FormAlert>
        </div>
      ) : null}
      <Field label="Name" name="name" error={errors.name}>
        <input name="name" defaultValue={initial?.name} maxLength={200} className={inputClassName(Boolean(errors.name))} />
      </Field>
      <Field label="Country" name="country" error={errors.country}>
        <select name="country" defaultValue={initial?.country ?? countries[0]} className={inputClassName(Boolean(errors.country))}>
          {countries.map((code) => (
            <option key={code} value={code}>
              {COUNTRY_NAMES[code] ?? code}
            </option>
          ))}
        </select>
      </Field>
      <Field label="City" name="city" optional>
        <input name="city" defaultValue={initial?.city} maxLength={100} className={inputClassName()} />
      </Field>
      <Field label="Official website" name="website" error={errors.website} optional>
        <input name="website" type="url" defaultValue={initial?.website ?? ""} placeholder="https://www.example.ac.uk" className={inputClassName(Boolean(errors.website))} />
      </Field>
      <div className="grid grid-cols-3 gap-2 sm:col-span-2">
        <Field label="Ranking source" name="rankSource" optional>
          <input name="rankSource" defaultValue={ranking?.source ?? "QS"} maxLength={60} className={inputClassName()} />
        </Field>
        <Field label="Year" name="rankYear" optional>
          <input name="rankYear" inputMode="numeric" defaultValue={ranking?.year ?? ""} placeholder="2026" className={inputClassName()} />
        </Field>
        <Field label="Rank" name="rank" error={errors["rankings.0.rank"]} optional>
          <input name="rank" inputMode="numeric" defaultValue={ranking?.rank ?? ""} className={inputClassName(Boolean(errors["rankings.0.rank"]))} />
        </Field>
      </div>
      <fieldset className="grid gap-3 rounded-lg border border-dashed border-line-strong p-3 sm:col-span-2 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Internal: never shown to students</legend>
        <Field label="Pathway provider" name="pathwayProvider" optional>
          <input name="pathwayProvider" defaultValue={initial?.internal.pathwayProvider ?? ""} maxLength={120} className={inputClassName()} />
        </Field>
        <Field label="Commission %" name="commissionPercent" error={errors["internal.commissionPercent"]} optional>
          <input name="commissionPercent" inputMode="decimal" defaultValue={initial?.internal.commissionPercent ?? ""} className={inputClassName(Boolean(errors["internal.commissionPercent"]))} />
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="partner" defaultChecked={initial?.internal.partner ?? false} />
          Partner university
        </label>
        <Field label="Notes" name="notes" optional>
          <textarea name="notes" rows={2} maxLength={2000} defaultValue={initial?.internal.notes} className={`${inputClassName()} py-2`} />
        </Field>
      </fieldset>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={initial?.active ?? true} />
        Show in the finder
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : initial?.universityId ? "Save university" : "Add university"}
        </Button>
      </div>
    </form>
  );
}

export type CourseFormValues = {
  courseId?: string;
  name: string;
  level: (typeof LEVELS)[number];
  subject: (typeof SUBJECT_KEYS)[number] | null;
  durationMonths: number;
  intakes: number[];
  /** null = fee not known yet (students see "check current fee"). */
  tuition: { amountMinor: number; currency: (typeof FEE_CURRENCIES)[number]; academicYear: string; sourceUrl: string; verifiedOn: string } | null;
  englishIelts: number | null;
  englishNote: string;
  academicMinPercent: number | null;
  academicNote: string;
  deadline: string | null;
  courseUrl: string;
  internalNotes: string;
  active: boolean;
  entryRoute: EntryRoute | null;
  qualificationType: string | null;
  campus: string;
  features: string[];
};

/** A course with its fee, the fee's source page and the day it was checked (UNI-02). */
export function CourseForm({ universityId, initial, today }: { universityId: string; initial?: CourseFormValues; today: string }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<Alert>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    // A blank fee saves the course without one: students then see "check current fee".
    const fee = text("fee") ? toMinor(text("fee")) : null;
    if (text("fee") && fee === null) {
      setErrors({ "tuition.amountMinor": "Enter the yearly tuition, e.g. 21500, or leave it blank" });
      return;
    }
    const number = (name: string) => (text(name) ? Number(text(name)) : null);
    startTransition(async () => {
      const result = await saveCourse({
        ...(initial?.courseId ? { courseId: initial.courseId } : {}),
        universityId,
        name: text("name"),
        level: text("level") as CourseFormValues["level"],
        subject: text("subject") as (typeof SUBJECT_KEYS)[number],
        durationMonths: Number(text("durationMonths")),
        intakes: form.getAll("intakes").map(Number),
        tuition:
          fee === null
            ? null
            : { amountMinor: fee, currency: text("currency") as (typeof FEE_CURRENCIES)[number], academicYear: text("academicYear"), sourceUrl: text("sourceUrl"), verifiedOn: text("verifiedOn") },
        entryRoute: (text("entryRoute") || null) as EntryRoute | null,
        qualificationType: text("qualificationType") || null,
        campus: text("campus"),
        features: text("features")
          .split(";")
          .map((feature) => feature.trim())
          .filter(Boolean),
        english: { ielts: number("ielts"), note: text("englishNote") },
        academic: { minPercent: number("minPercent"), note: text("academicNote") },
        deadline: text("deadline") || null,
        courseUrl: text("courseUrl"),
        internalNotes: text("internalNotes"),
        active: form.get("active") === "on",
      });
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setAlert({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
        return;
      }
      setErrors({});
      setAlert({ tone: "success", text: "Course saved." });
      if (!initial?.courseId) formElement.reset();
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2">
      {alert ? (
        <div className="sm:col-span-2">
          <FormAlert tone={alert.tone}>{alert.text}</FormAlert>
        </div>
      ) : null}
      <Field label="Course name" name="name" error={errors.name}>
        <input name="name" defaultValue={initial?.name} maxLength={200} className={inputClassName(Boolean(errors.name))} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Level" name="level">
          <select name="level" defaultValue={initial?.level ?? "masters"} className={inputClassName()}>
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                {LEVEL_LABELS[level]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Months" name="durationMonths" error={errors.durationMonths}>
          <input name="durationMonths" inputMode="numeric" defaultValue={initial?.durationMonths ?? 12} className={inputClassName(Boolean(errors.durationMonths))} />
        </Field>
      </div>
      <Field label="Entry route" name="entryRoute" optional>
        <select name="entryRoute" defaultValue={initial?.entryRoute ?? ""} className={inputClassName()}>
          <option value="">Not stated</option>
          {ENTRY_ROUTES.map((route) => (
            <option key={route} value={route}>
              {ENTRY_ROUTE_LABELS[route]}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Qualification" name="qualificationType" error={errors.qualificationType} optional>
          <input name="qualificationType" defaultValue={initial?.qualificationType ?? ""} maxLength={60} placeholder="BSc, MEng, HND" className={inputClassName(Boolean(errors.qualificationType))} />
        </Field>
        <Field label="Campus" name="campus" error={errors.campus} optional>
          <input name="campus" defaultValue={initial?.campus ?? ""} maxLength={120} className={inputClassName(Boolean(errors.campus))} />
        </Field>
      </div>
      <Field label="Course features, separated by ;" name="features" error={errors.features} optional>
        <input name="features" defaultValue={initial?.features.join("; ") ?? ""} placeholder="placement year option; year abroad option" className={inputClassName(Boolean(errors.features))} />
      </Field>
      <Field label="Subject" name="subject">
        <select name="subject" defaultValue={initial?.subject ?? SUBJECT_KEYS[0]} className={inputClassName()}>
          {SUBJECT_KEYS.map((key) => (
            <option key={key} value={key}>
              {SUBJECTS[key].label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Official course page" name="courseUrl" error={errors.courseUrl}>
        <input name="courseUrl" type="url" defaultValue={initial?.courseUrl} placeholder="https://" className={inputClassName(Boolean(errors.courseUrl))} />
      </Field>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1 text-sm font-semibold">Intakes</legend>
        <div className="flex flex-wrap gap-x-3">
          {MONTHS.map((month, index) => (
            <label key={month} className="flex min-h-11 items-center gap-1 text-sm">
              <input type="checkbox" name="intakes" value={index + 1} defaultChecked={initial?.intakes.includes(index + 1)} />
              {month}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-3 rounded-lg border border-line p-3 sm:col-span-2 sm:grid-cols-2">
        <legend className="px-1 text-sm font-semibold">Tuition fee (from the university&apos;s own site; leave the fee blank if not known yet)</legend>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Per year" name="fee" error={errors["tuition.amountMinor"]}>
            <input name="fee" inputMode="decimal" defaultValue={initial?.tuition ? String(initial.tuition.amountMinor / 100) : ""} className={inputClassName(Boolean(errors["tuition.amountMinor"]))} />
          </Field>
          <Field label="Currency" name="currency">
            <select name="currency" defaultValue={initial?.tuition?.currency ?? "GBP"} className={inputClassName()}>
              {FEE_CURRENCIES.map((currency) => (
                <option key={currency}>{currency}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Academic year" name="academicYear" error={errors["tuition.academicYear"]}>
          <input name="academicYear" defaultValue={initial?.tuition?.academicYear ?? ""} placeholder="2026/27" className={inputClassName(Boolean(errors["tuition.academicYear"]))} />
        </Field>
        <Field label="Fee source page" name="sourceUrl" error={errors["tuition.sourceUrl"]}>
          <input name="sourceUrl" type="url" defaultValue={initial?.tuition?.sourceUrl} placeholder="https://" className={inputClassName(Boolean(errors["tuition.sourceUrl"]))} />
        </Field>
        <DateField name="verifiedOn" label="Checked on" defaultValue={initial?.tuition?.verifiedOn ?? today} years={{ from: Number(today.slice(0, 4)) - 5, to: Number(today.slice(0, 4)) }} error={errors["tuition.verifiedOn"]} />
      </fieldset>
      <Field label="Minimum IELTS" name="ielts" error={errors["english.ielts"]} optional>
        <input name="ielts" inputMode="decimal" defaultValue={initial?.englishIelts ?? ""} className={inputClassName(Boolean(errors["english.ielts"]))} />
      </Field>
      <Field label="English note" name="englishNote" optional>
        <input name="englishNote" defaultValue={initial?.englishNote} maxLength={300} className={inputClassName()} />
      </Field>
      <Field label="Minimum grade %" name="minPercent" error={errors["academic.minPercent"]} optional>
        <input name="minPercent" inputMode="decimal" defaultValue={initial?.academicMinPercent ?? ""} placeholder="60" className={inputClassName(Boolean(errors["academic.minPercent"]))} />
      </Field>
      <Field label="Academic requirement as published" name="academicNote" optional>
        <input name="academicNote" defaultValue={initial?.academicNote} maxLength={300} placeholder="2:1 or equivalent" className={inputClassName()} />
      </Field>
      <DateField
        name="deadline"
        label={
          <>
            Application deadline <span className="font-normal text-ink-muted">(optional)</span>
          </>
        }
        defaultValue={initial?.deadline ?? ""}
        error={errors.deadline}
      />
      <Field label="Internal notes (never shown to students)" name="internalNotes" optional>
        <input name="internalNotes" defaultValue={initial?.internalNotes} maxLength={2000} className={inputClassName()} />
      </Field>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={initial?.active ?? true} />
        Show in the finder
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : initial?.courseId ? "Save course" : "Add course"}
        </Button>
      </div>
    </form>
  );
}

/** UNI-04: a counsellor adds or updates a course on a student's shortlist, with a comment. */
export function ShortlistItemForm({ studentId, courseId, comment, onList }: { studentId: string; courseId: string; comment: string; onList: boolean }) {
  const router = useRouter();
  const [alert, setAlert] = useState<Alert>(null);
  const [pending, startTransition] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("comment") ?? "").trim();
    startTransition(async () => {
      const result = await saveShortlistItem({ studentId, courseId, comment: text });
      setAlert(result.ok ? { tone: "success", text: onList ? "Comment saved." : "Added to the shortlist." } : { tone: "error", text: result.error.message });
      if (result.ok) router.refresh();
    });
  }
  function onRemove() {
    startTransition(async () => {
      const result = await removeShortlistItem({ studentId, courseId });
      if (!result.ok) setAlert({ tone: "error", text: result.error.message });
      else router.refresh();
    });
  }
  return (
    <form method="post" onSubmit={onSubmit} className="flex w-full flex-col gap-2">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      <label className={LABEL_CLASS}>
        Counsellor comment
        <textarea name="comment" rows={2} maxLength={1000} defaultValue={comment} className={`${inputClassName()} py-2`} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={onList ? "secondary" : "primary"} disabled={pending}>
          {onList ? "Save comment" : "Add to shortlist"}
        </Button>
        {onList ? (
          <Button type="button" variant="ghost" onClick={onRemove} disabled={pending}>
            Remove
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function RemoveFavouriteButton({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await removeFavourite({ courseId });
          if (result.ok) router.refresh();
        })
      }
    >
      Remove
    </Button>
  );
}
