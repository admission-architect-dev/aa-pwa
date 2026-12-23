"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState, useTransition } from "react";

import { FormAlert } from "@/components/feedback/form-alert";
import { DateField } from "@/components/forms/date-field";
import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { Button } from "@/components/ui/button";
import { fieldErrors } from "@/features/auth/components/field-errors";
import { toMinor } from "@/features/payments/money";
import { COUNTRY_NAMES, MONTHS } from "@/features/university-finder/constants/university.constants";

import { APPLICATION_STATUSES, type ApplicationRoute, type ApplicationStatus, ROUTE_LABELS, ROUTES, STATUS_LABELS } from "../constants";
import { approveChecklistItem, createApplication, createCalendarFeed, deleteApplication, revokeCalendarFeed, updateApplication } from "../server/actions";

type Alert = { tone: "error" | "success"; text: string } | null;

export type ApplicationFormValues = {
  applicationId: string;
  universityName: string;
  courseName: string;
  country: string;
  intake: { month: number; year: number };
  route: ApplicationRoute;
  deadline: string | null;
  status: ApplicationStatus;
  feePaid: { amountMinor: number; currency: string } | null;
  decisionNote: string;
};

/** APP-01: add an application (for yourself, or for a student as their counsellor), or edit one. */
export function ApplicationForm({ countries, studentId, initial, detailBasePath, thisYear }: { countries: string[]; studentId?: string; initial?: ApplicationFormValues; detailBasePath: string; thisYear: number }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<Alert>(null);
  const [pending, startTransition] = useTransition();
  const allCountries = initial && !countries.includes(initial.country) ? [...countries, initial.country] : countries;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const fee = text("fee");
    const feeMinor = fee ? toMinor(fee) : null;
    if (fee && feeMinor === null) {
      setErrors({ "feePaid.amountMinor": "Enter an amount, e.g. 28" });
      return;
    }
    const details = {
      universityName: text("universityName"),
      courseName: text("courseName"),
      country: text("country"),
      intake: { month: Number(text("intakeMonth")), year: Number(text("intakeYear")) },
      route: text("route") as ApplicationRoute,
      deadline: text("deadline") || null,
      feePaid: feeMinor !== null ? { amountMinor: feeMinor, currency: text("feeCurrency") as "PKR" } : null,
      decisionNote: text("decisionNote"),
      status: text("status"),
    };
    startTransition(async () => {
      const result = initial
        ? await updateApplication({ applicationId: initial.applicationId, ...details })
        : await createApplication({ ...details, ...(studentId ? { studentId } : {}), imported: form.get("imported") === "on" });
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        setAlert({ tone: "error", text: result.error.details[0]?.message ?? result.error.message });
        return;
      }
      setErrors({});
      if (!initial && "applicationId" in result.data) {
        router.push(`${detailBasePath}/${result.data.applicationId}`);
        return;
      }
      setAlert({ tone: "success", text: "Saved." });
      router.refresh();
    });
  }

  const error = (name: string) => (errors[name] ? <span className={ERROR_CLASS}>{errors[name]}</span> : null);

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2">
      {alert ? (
        <div className="sm:col-span-2">
          <FormAlert tone={alert.tone}>{alert.text}</FormAlert>
        </div>
      ) : null}
      <label className={LABEL_CLASS}>
        University
        <input name="universityName" defaultValue={initial?.universityName} maxLength={200} className={inputClassName(Boolean(errors.universityName))} />
        {error("universityName")}
      </label>
      <label className={LABEL_CLASS}>
        Course
        <input name="courseName" defaultValue={initial?.courseName} maxLength={200} className={inputClassName(Boolean(errors.courseName))} />
        {error("courseName")}
      </label>
      <label className={LABEL_CLASS}>
        Country
        <select name="country" defaultValue={initial?.country ?? allCountries[0]} className={inputClassName(Boolean(errors.country))}>
          {allCountries.map((code) => (
            <option key={code} value={code}>
              {COUNTRY_NAMES[code] ?? code}
            </option>
          ))}
        </select>
      </label>
      <label className={LABEL_CLASS}>
        How you apply
        <select name="route" defaultValue={initial?.route ?? "direct"} className={inputClassName()}>
          {ROUTES.map((route) => (
            <option key={route} value={route}>
              {ROUTE_LABELS[route]}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL_CLASS}>
          Intake month
          <select name="intakeMonth" defaultValue={initial?.intake.month ?? 9} className={inputClassName()}>
            {MONTHS.map((month, index) => (
              <option key={month} value={index + 1}>
                {month}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL_CLASS}>
          Year
          <input name="intakeYear" inputMode="numeric" defaultValue={initial?.intake.year ?? thisYear + 1} className={inputClassName(Boolean(errors["intake.year"]))} />
          {error("intake.year")}
        </label>
      </div>
      <DateField
        name="deadline"
        label={
          <>
            Deadline <span className="font-normal text-ink-muted">(optional)</span>
          </>
        }
        defaultValue={initial?.deadline ?? ""}
        error={errors.deadline}
      />
      <label className={LABEL_CLASS}>
        Status
        <select name="status" defaultValue={initial?.status ?? "planning"} className={inputClassName(Boolean(errors.status))}>
          {APPLICATION_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
        {error("status")}
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL_CLASS}>
          Application fee paid <span className="font-normal text-ink-muted">(optional)</span>
          <input name="fee" inputMode="decimal" defaultValue={initial?.feePaid ? String(initial.feePaid.amountMinor / 100) : ""} className={inputClassName(Boolean(errors["feePaid.amountMinor"]))} />
          {error("feePaid.amountMinor")}
        </label>
        <label className={LABEL_CLASS}>
          Currency
          <select name="feeCurrency" defaultValue={initial?.feePaid?.currency ?? "GBP"} className={inputClassName()}>
            {["PKR", "USD", "GBP", "EUR", "CAD", "AUD"].map((currency) => (
              <option key={currency}>{currency}</option>
            ))}
          </select>
        </label>
      </div>
      <label className={`${LABEL_CLASS} sm:col-span-2`}>
        Decision or notes <span className="font-normal text-ink-muted">(optional)</span>
        <textarea name="decisionNote" rows={2} maxLength={2000} defaultValue={initial?.decisionNote} className={`${inputClassName()} py-2`} />
      </label>
      {!initial ? (
        <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="imported" />
          I started this application before (allows a deadline that has passed)
        </label>
      ) : null}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : initial ? "Save changes" : "Add application"}
        </Button>
      </div>
    </form>
  );
}

/** APP-02: counsellors only (the server checks again). */
export function ApproveItemButton({ applicationId, typeKey, slot, approved }: { applicationId: string; typeKey: string; slot: number; approved: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex items-center gap-2">
      <Button
        type="button"
        variant={approved ? "ghost" : "secondary"}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await approveChecklistItem({ applicationId, typeKey, slot, approved: !approved });
            if (!result.ok) setMessage(result.error.message);
            else router.refresh();
          })
        }
      >
        {approved ? "Undo approval" : "Approve"}
      </Button>
      {message ? <span className={ERROR_CLASS}>{message}</span> : null}
    </span>
  );
}

export function DeleteApplicationButton({ applicationId, listPath }: { applicationId: string; listPath: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  if (!confirming)
    return (
      <Button type="button" variant="ghost" onClick={() => setConfirming(true)}>
        Delete application
      </Button>
    );
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      Delete it for good?
      <Button
        type="button"
        variant="secondary"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await deleteApplication({ applicationId });
            if (result.ok) router.push(listPath);
          })
        }
      >
        Yes, delete
      </Button>
      <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
        Keep it
      </Button>
    </span>
  );
}

/** APP-04: a private calendar link. Making a new one or turning it off stops the old link. */
export function CalendarFeedControls({ hasFeed }: { hasFeed: boolean }) {
  const router = useRouter();
  const [link, setLink] = useState<string | null>(null);
  const [alert, setAlert] = useState<Alert>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-3">
      {alert ? <FormAlert tone={alert.tone}>{alert.text}</FormAlert> : null}
      {link ? (
        <label className={LABEL_CLASS}>
          Your calendar link (shown once; keep it private)
          <input readOnly value={link} onFocus={(event) => event.currentTarget.select()} className={inputClassName()} />
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await createCalendarFeed({});
              if (!result.ok) return setAlert({ tone: "error", text: result.error.message });
              setLink(new URL(result.data.path, window.location.origin).toString());
              setAlert({ tone: "success", text: hasFeed ? "New link made. The old one no longer works." : "Link made. Add it to Google Calendar or Outlook as a calendar from a URL." });
              router.refresh();
            })
          }
        >
          {hasFeed ? "Make a new link" : "Get a calendar link"}
        </Button>
        {hasFeed ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await revokeCalendarFeed({});
                if (!result.ok) return setAlert({ tone: "error", text: result.error.message });
                setLink(null);
                setAlert({ tone: "success", text: "Calendar link turned off." });
                router.refresh();
              })
            }
          >
            Turn off link
          </Button>
        ) : null}
      </div>
    </div>
  );
}
