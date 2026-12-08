"use client";

import { type KeyboardEvent, useId, useState } from "react";

import { ERROR_CLASS, inputClassName, LABEL_CLASS } from "@/components/forms/field-styles";
import { buttonClassName } from "@/components/ui/button";
import { countryCodeFor, countryNameOf, type CountryOption } from "@/lib/countries";

/**
 * Pickers for forms (profile, mentor availability). Each keeps the form's original field: a hidden input with
 * the same name and the same value format the text boxes sent, so the server action and its
 * validation messages are unchanged.
 */

const CHIP = "inline-flex min-h-11 items-center gap-2 rounded-full border border-brand bg-brand-soft pl-4 pr-1 text-sm font-bold text-brand";
const REMOVE = "inline-flex size-9 items-center justify-center rounded-full text-brand hover:bg-white focus-visible:outline-2 focus-visible:outline-brand";

function Datalist({ id, options }: { id: string; options: readonly CountryOption[] }) {
  return (
    <datalist id={id}>
      {options.map((option) => (
        <option key={option.code} value={option.name} />
      ))}
    </datalist>
  );
}

/**
 * A searchable dropdown: type to filter the list by name; the hidden field sends the option's
 * code. Text that matches nothing is sent as typed, so the server's message still applies.
 */
export function SearchSelect({
  name,
  label,
  defaultCode,
  options,
  error,
  placeholder,
  autoComplete = "off",
}: {
  name: string;
  label: string;
  defaultCode: string | null;
  options: readonly CountryOption[];
  error?: string;
  placeholder: string;
  autoComplete?: string;
}) {
  const listId = useId();
  const [text, setText] = useState(defaultCode ? (options.find((option) => option.code === defaultCode)?.name ?? defaultCode) : "");
  const value = countryCodeFor(text, options) ?? text.trim();
  return (
    <label className={LABEL_CLASS}>
      {label}
      <input
        type="text"
        list={listId}
        value={text}
        onChange={(event) => setText(event.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        className={inputClassName(Boolean(error))}
      />
      <Datalist id={listId} options={options} />
      <input type="hidden" name={name} value={value} />
      {error ? <span className={ERROR_CLASS}>{error}</span> : null}
    </label>
  );
}

/** Country of residence: type to search by name; sends the 2-letter code. */
export function CountrySelect({ defaultCode, ...props }: { name: string; label: string; defaultCode: string | null; options: readonly CountryOption[]; error?: string }) {
  return <SearchSelect {...props} defaultCode={defaultCode?.toUpperCase() ?? null} placeholder="Start typing, e.g. Pakistan" autoComplete="country-name" />;
}

type ChipsProps = {
  name: string;
  label: string;
  hint: string;
  max: number;
  error?: string;
  /** Shown on the Add button and to screen readers, e.g. "country". */
  noun: string;
};

function ChipField({
  name,
  label,
  hint,
  max,
  error,
  noun,
  items,
  display,
  onAdd,
  onRemove,
  listId,
  draft,
  setDraft,
  problem,
  placeholder,
}: ChipsProps & {
  items: string[];
  display: (item: string) => string;
  onAdd: () => void;
  onRemove: (item: string) => void;
  listId?: string;
  draft: string;
  setDraft: (value: string) => void;
  problem: string | null;
  placeholder: string;
}) {
  const inputId = useId();
  const hintId = useId();
  const full = items.length >= max;
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    // Enter adds the chip instead of submitting the whole form.
    if (event.key === "Enter") {
      event.preventDefault();
      onAdd();
    }
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-semibold text-ink">
        {label}
      </label>
      {items.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={`${label}: chosen`}>
          {items.map((item) => (
            <li key={item} className={CHIP}>
              {display(item)}
              <button type="button" onClick={() => onRemove(item)} className={REMOVE} aria-label={`Remove ${display(item)}`}>
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <input
          id={inputId}
          type="text"
          list={listId}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          disabled={full}
          placeholder={full ? `You've chosen ${max}` : placeholder}
          aria-describedby={hintId}
          aria-invalid={error || problem ? true : undefined}
          className={`${inputClassName(Boolean(error || problem))} min-w-0 flex-1`}
        />
        <button type="button" onClick={onAdd} disabled={full || !draft.trim()} className={buttonClassName({ variant: "secondary" })}>
          Add<span className="sr-only"> {noun}</span>
        </button>
      </div>
      <span id={hintId} className="text-sm font-normal text-ink-muted">
        {hint}
      </span>
      <input type="hidden" name={name} value={items.join(", ")} />
      {problem ? <span className={ERROR_CLASS}>{problem}</span> : null}
      {error ? <span className={ERROR_CLASS}>{error}</span> : null}
    </div>
  );
}

/** Countries you're considering: up to `max` chips; sends "GB, CA" as before. */
export function CountryChips({ defaultCodes, options, ...props }: ChipsProps & { defaultCodes: readonly string[]; options: readonly CountryOption[] }) {
  const listId = useId();
  const [codes, setCodes] = useState<string[]>(() => [...defaultCodes]);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  function add() {
    const code = countryCodeFor(draft, options);
    if (!code) {
      setProblem("Choose a country from the list.");
      return;
    }
    setProblem(null);
    setDraft("");
    setCodes((current) => (current.includes(code) || current.length >= props.max ? current : [...current, code]));
  }
  return (
    <>
    <ChipField
      {...props}
      items={codes}
      display={(code) => countryNameOf(code, options)}
      onAdd={add}
      onRemove={(code) => setCodes((current) => current.filter((item) => item !== code))}
      listId={listId}
      draft={draft}
      setDraft={(value) => {
        setDraft(value);
        setProblem(null);
      }}
      problem={problem}
      placeholder="Type a country, e.g. Canada"
    />
    <Datalist id={listId} options={options} />
    </>
  );
}

/** Subjects: add one at a time, up to `max`; sends "Computer Science, Data Science" as before. */
export function TextChips({ defaultValues, placeholder, ...props }: ChipsProps & { defaultValues: readonly string[]; placeholder: string }) {
  const [values, setValues] = useState<string[]>(() => [...defaultValues]);
  const [draft, setDraft] = useState("");
  function add() {
    // Commas separate subjects in the saved value, so a typed comma starts a new chip.
    const parts = draft.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length === 0) return;
    setDraft("");
    setValues((current) => {
      const next = [...current];
      for (const part of parts) {
        if (next.length >= props.max) break;
        if (!next.some((item) => item.toLowerCase() === part.toLowerCase())) next.push(part);
      }
      return next;
    });
  }
  return (
    <ChipField
      {...props}
      items={values}
      display={(value) => value}
      onAdd={add}
      onRemove={(value) => setValues((current) => current.filter((item) => item !== value))}
      draft={draft}
      setDraft={setDraft}
      problem={null}
      placeholder={placeholder}
    />
  );
}
