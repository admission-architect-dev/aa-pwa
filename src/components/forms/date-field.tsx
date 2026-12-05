"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { ERROR_CLASS, inputClassName } from "./field-styles";

/**
 * Date (and optional 24-hour time) as day / month / year boxes, so everyone sees the date
 * the same way whatever their browser's language. The browser's own date box follows the
 * browser's language (US order for en-US) and ignores the page's lang.
 *
 * A hidden input keeps the original field: same name, same value format as the old
 * <input type="date"> ("2027-02-01") or "datetime-local" ("2027-02-01T14:30"), and empty
 * until the date is complete, so server validation and its messages are unchanged.
 */

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

type Parts = { day: string; month: string; year: string; hour: string; minute: string };

const pad = (value: string | number) => String(value).padStart(2, "0");
const EMPTY: Parts = { day: "", month: "", year: "", hour: "", minute: "" };

/** "2027-02-01" or "2027-02-01T14:30" → parts; anything else → empty. */
export function splitDateValue(value: string | null | undefined): Parts {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value ?? "");
  if (!match) return EMPTY;
  return { year: match[1]!, month: String(Number(match[2])), day: String(Number(match[3])), hour: match[4] ?? "", minute: match[5] ?? "" };
}

/** Parts → the old input's value, or "" while incomplete or not a real date (e.g. 31 February). */
export function joinDateValue(parts: Parts, withTime: boolean): string {
  const { day, month, year, hour, minute } = parts;
  if (!day || !month || !year) return "";
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return "";
  const text = `${year}-${pad(month)}-${pad(day)}`;
  if (!withTime) return text;
  if (!hour) return "";
  return `${text}T${pad(hour)}:${pad(minute || "0")}`;
}

/** True when day, month and year are all chosen but don't make a date. */
export function isImpossibleDate(parts: Parts): boolean {
  return Boolean(parts.day && parts.month && parts.year) && joinDateValue({ ...parts, hour: "0" }, false) === "";
}

type DateFieldProps = {
  name: string;
  label: ReactNode;
  hint?: string;
  error?: string;
  required?: boolean;
  /** Adds hour and minute (24-hour) and sends "YYYY-MM-DDTHH:mm". */
  withTime?: boolean;
  defaultValue?: string | null;
  /** Controlled use: the current value and a callback with the new one ("" while incomplete). */
  value?: string;
  onChange?: (value: string) => void;
  /** Years offered; defaults to two years back to five ahead. */
  years?: { from: number; to: number };
  /** "bday" for dates of birth: lists the latest year first and lets the browser fill it in. */
  autoComplete?: "bday";
  className?: string;
};

export function DateField({ name, label, hint, error, required, withTime = false, defaultValue, value, onChange, years, autoComplete, className }: DateFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const initial = splitDateValue(value ?? defaultValue);
  const [parts, setParts] = useState<Parts>(initial);
  const lastSent = useRef(joinDateValue(initial, withTime));
  const hiddenRef = useRef<HTMLInputElement>(null);

  // A parent that changes the value (e.g. loading another record) moves the boxes too.
  useEffect(() => {
    if (value !== undefined && value !== lastSent.current) {
      lastSent.current = value;
      setParts(splitDateValue(value));
    }
  }, [value]);

  // form.reset() empties ordinary inputs; do the same for these boxes.
  useEffect(() => {
    const form = hiddenRef.current?.form;
    if (!form) return;
    const reset = () => setParts(splitDateValue(defaultValue));
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, [defaultValue]);

  const update = (change: Partial<Parts>) => {
    const next = { ...parts, ...change };
    setParts(next);
    const joined = joinDateValue(next, withTime);
    if (joined !== lastSent.current) {
      lastSent.current = joined;
      onChange?.(joined);
    }
  };

  const thisYear = new Date().getFullYear();
  const range = years ?? { from: thisYear - 2, to: thisYear + 5 };
  const yearList: number[] = [];
  for (let year = range.from; year <= range.to; year += 1) yearList.push(year);
  if (parts.year && !yearList.includes(Number(parts.year))) yearList.push(Number(parts.year));
  yearList.sort((a, b) => (autoComplete === "bday" ? b - a : a - b));

  const impossible = isImpossibleDate(parts);
  const describedBy = [hint ? hintId : null, error || impossible ? errorId : null].filter(Boolean).join(" ") || undefined;
  const box = (wide = false) => `${inputClassName(Boolean(error || impossible))} ${wide ? "min-w-0 flex-[2]" : "min-w-0 flex-1"}`;
  const common = { required, "aria-invalid": error || impossible ? true : undefined, "aria-describedby": describedBy } as const;

  return (
    <fieldset className={`flex min-w-0 flex-col gap-1.5 ${className ?? ""}`}>
      <legend className="mb-1.5 text-sm font-semibold text-ink">{label}</legend>
      {hint ? (
        <p id={hintId} className="text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <div className="flex min-w-0 flex-[3] basis-60 gap-2">
          <select aria-label="Day" value={parts.day} onChange={(event) => update({ day: event.target.value })} autoComplete={autoComplete ? "bday-day" : "off"} className={box()} {...common}>
            <option value="">Day</option>
            {Array.from({ length: 31 }, (_, index) => (
              <option key={index + 1} value={String(index + 1)}>
                {index + 1}
              </option>
            ))}
          </select>
          <select aria-label="Month" value={parts.month} onChange={(event) => update({ month: event.target.value })} autoComplete={autoComplete ? "bday-month" : "off"} className={box(true)} {...common}>
            <option value="">Month</option>
            {MONTHS.map((month, index) => (
              <option key={month} value={String(index + 1)}>
                {month}
              </option>
            ))}
          </select>
          <select aria-label="Year" value={parts.year} onChange={(event) => update({ year: event.target.value })} autoComplete={autoComplete ? "bday-year" : "off"} className={box()} {...common}>
            <option value="">Year</option>
            {yearList.map((year) => (
              <option key={year} value={String(year)}>
                {year}
              </option>
            ))}
          </select>
        </div>
        {withTime ? (
          <div className="flex min-w-0 flex-1 basis-36 items-center gap-1">
            <select aria-label="Hour (24-hour)" value={parts.hour} onChange={(event) => update({ hour: event.target.value })} className={box()} {...common}>
              <option value="">Hour</option>
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={pad(hour)}>
                  {pad(hour)}
                </option>
              ))}
            </select>
            <span aria-hidden="true" className="font-bold">
              :
            </span>
            <select aria-label="Minute" value={parts.minute} onChange={(event) => update({ minute: event.target.value })} className={box()} {...common}>
              <option value="">Min</option>
              {Array.from({ length: 60 }, (_, minute) => (
                <option key={minute} value={pad(minute)}>
                  {pad(minute)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      <input ref={hiddenRef} type="hidden" name={name} value={joinDateValue(parts, withTime)} />
      {impossible ? (
        <span id={errorId} className={ERROR_CLASS}>
          That date doesn&apos;t exist. Check the day and month.
        </span>
      ) : error ? (
        <span id={errorId} className={ERROR_CLASS}>
          {error}
        </span>
      ) : null}
    </fieldset>
  );
}
