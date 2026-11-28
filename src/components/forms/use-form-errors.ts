"use client";

import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from "react";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isField(target: EventTarget | null): target is Field {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;
}

function valueOf(field: Field): string {
  if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) return field.checked ? "on" : "";
  return field.value;
}

/**
 * Field errors for a form the server validates (QA pass 2, 2026-11-28).
 *
 * - After a failed submit, `showErrors` moves keyboard focus to the first invalid field,
 *   or to the error message when no single field is at fault.
 * - Leaving a field (or changing a checkbox or select) clears that field's error once its
 *   value has changed and passes the browser's own checks. Other fields keep their errors.
 *   When every field error is fixed, a message that only summarised them goes too.
 *   The server still re-checks everything on the next submit.
 *
 * Spread `fieldEvents` and `ref={formRef}` onto the <form>.
 */
export function useFormErrors() {
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [shownCount, setShownCount] = useState(0);
  /** Each field's value when its error was shown, so an unchanged value keeps its error. */
  const rejected = useRef<Map<string, string>>(new Map());
  /** True when the form-level message only summarises field errors, so it goes once they are all fixed. */
  const summaryOfFields = useRef(false);

  useEffect(() => {
    const form = formRef.current;
    if (shownCount === 0 || !form) return;
    const field = form.querySelector<HTMLElement>('[aria-invalid="true"]');
    const target = field ?? form.querySelector<HTMLElement>('[role="alert"]');
    if (!target) return;
    if (!field) target.tabIndex = -1;
    target.focus();
  }, [shownCount]);

  const showErrors = useCallback((fields: Record<string, string>, message: string | null) => {
    const form = formRef.current;
    rejected.current = new Map();
    if (form) {
      for (const element of Array.from(form.elements)) {
        if (isField(element) && element.name && element.name in fields) rejected.current.set(element.name, valueOf(element));
      }
    }
    summaryOfFields.current = Object.keys(fields).length > 0;
    setErrors(fields);
    setFormError(message);
    setShownCount((count) => count + 1);
  }, []);

  const clearIfFixed = useCallback((field: Field) => {
    const name = field.name;
    if (!name || !rejected.current.has(name) || rejected.current.get(name) === valueOf(field) || !field.checkValidity()) return;
    rejected.current.delete(name);
    setErrors((current) => {
      if (!(name in current)) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
    if (rejected.current.size === 0 && summaryOfFields.current) setFormError(null);
  }, []);

  const fieldEvents = {
    onBlur: (event: SyntheticEvent<HTMLFormElement>) => {
      if (isField(event.target)) clearIfFixed(event.target);
    },
    onChange: (event: SyntheticEvent<HTMLFormElement>) => {
      const target = event.target;
      // Text is checked when the person leaves the field, not on every key.
      if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && (target.type === "checkbox" || target.type === "radio"))) clearIfFixed(target);
    },
  };

  return { formRef, errors, formError, setFormError, showErrors, fieldEvents };
}
