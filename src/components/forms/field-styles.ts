import clsx from "clsx";

/** Shared look for plain inputs and selects inside feature forms. */
export function inputClassName(hasError = false): string {
  return clsx(
    "min-h-11 w-full rounded-control border bg-surface px-3 text-base text-ink outline-none",
    "focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-1",
    hasError ? "border-danger" : "border-field-line hover:border-brand",
  );
}

export const LABEL_CLASS = "flex flex-col gap-1.5 text-sm font-semibold text-ink";
export const ERROR_CLASS = "text-sm font-medium text-danger";
