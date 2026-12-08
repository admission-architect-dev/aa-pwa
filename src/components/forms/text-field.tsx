import type { InputHTMLAttributes } from "react";
import clsx from "clsx";

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "name"> & {
  name: string;
  label: string;
  hint?: string;
  error?: string;
};

/**
 * Labelled input with an optional hint and error, wired up for screen readers
 * (aria-describedby, aria-invalid). The error replaces nothing: the hint stays.
 */
export function TextField({ name, label, hint, error, className, ...inputProps }: TextFieldProps) {
  const id = `field-${name}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      {hint ? (
        <p id={hintId} className="text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
      <input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        className={clsx(
          "min-h-11 rounded-control border bg-surface px-3 text-base text-ink outline-none",
          "focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-1",
          error ? "border-danger" : "border-field-line hover:border-brand",
        )}
        {...inputProps}
      />
      {error ? (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
