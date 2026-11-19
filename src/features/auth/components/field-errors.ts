import type { ErrorBody } from "@/lib/errors/app-error";

/** First error message per field, from the standard error body (SRD 2.3). */
export function fieldErrors(error: ErrorBody["error"]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const detail of error.details) {
    if (detail.field && !(detail.field in result)) result[detail.field] = detail.message;
  }
  return result;
}

/** A form's text values, without files. */
export function formValues(form: HTMLFormElement): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of new FormData(form)) {
    if (typeof value === "string") values[key] = value;
  }
  return values;
}
