import type { TextareaHTMLAttributes } from "react";
import clsx from "clsx";

type TextareaFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "name"> & {
  name: string;
  label: string;
  error?: string;
};

/** Labelled multi-line input with an error wired up for screen readers. */
export function TextareaField({ name, label, error, className, ...textareaProps }: TextareaFieldProps) {
  const id = `field-${name}`;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
        className={clsx(
          "rounded-control border bg-surface px-3 py-2.5 text-base text-ink outline-none",
          "focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-1",
          error ? "border-danger" : "border-field-line hover:border-brand",
        )}
        {...textareaProps}
      />
      {error ? (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
